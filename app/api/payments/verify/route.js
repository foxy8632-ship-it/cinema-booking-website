import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { jsonError } from "@/lib/http";
import { holdIsIntact, lockBooking, releaseBooking } from "@/lib/bookings";
import { finalizePayment } from "@/lib/payments";

export async function POST(request) {
  const { user, error } = await requirePermission(request, "payment:verify");
  if (error) return error;
  const body = await request.json().catch(() => ({}));
  const bookingId = Number(body.bookingId);
  const decision = ["confirm", "reject"].includes(body.decision) ? body.decision : null;
  if (!Number.isSafeInteger(bookingId) || !decision) return jsonError("Choose a payment and a decision.");
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const booking = await lockBooking(connection, bookingId);
    if (!booking || (user.role !== "admin" && String(booking.cinema_id) !== String(user.assigned_cinema_id))) {
      await connection.rollback(); return jsonError("Payment not found for your cinema.", 404);
    }
    const [payments] = await connection.execute("SELECT id, payer_ref FROM payments WHERE booking_id = ? AND status = 'verifying' FOR UPDATE", [bookingId]);
    if (!payments[0] || booking.status !== "pending") { await connection.rollback(); return jsonError("This payment is no longer waiting for verification.", 409); }
    if (decision === "reject") {
      await connection.execute("UPDATE payments SET status = 'failed', verified_by_user_id = ? WHERE id = ?", [user.id, payments[0].id]);
      await releaseBooking(connection, bookingId, "cancelled", "Payment could not be verified");
      await writeAudit(connection, user.id, "payment.rejected", "booking", bookingId, { reference: booking.reference });
      await connection.commit();
      return NextResponse.json({ ok: true, decision });
    }
    if (!(await holdIsIntact(connection, booking))) {
      await connection.execute("UPDATE payments SET status = 'failed' WHERE id = ?", [payments[0].id]);
      await releaseBooking(connection, bookingId, "expired");
      await connection.commit();
      return jsonError("The seat hold expired before verification, so the seats were released. Refund the transfer to the customer and ask them to rebook.", 409);
    }
    await finalizePayment(connection, booking, { provider: "promptpay", transactionRef: `PP-${booking.reference}`, verifiedBy: user.id });
    await writeAudit(connection, user.id, "payment.confirmed", "booking", bookingId, { reference: booking.reference, payerRef: payments[0].payer_ref });
    await connection.commit();
    return NextResponse.json({ ok: true, decision });
  } catch {
    await connection.rollback();
    return jsonError("Could not record the verification.", 500);
  } finally { connection.release(); }
}
