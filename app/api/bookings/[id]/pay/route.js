import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { cleanText, jsonError } from "@/lib/http";
import { holdIsIntact, lockBooking, releaseBooking } from "@/lib/bookings";
import { finalizePayment, paymentConfig, verifyMinutes } from "@/lib/payments";
import { rateLimit } from "@/lib/rate-limit";

// method "demo": instant demo payment. method "promptpay": customer transfers via the QR and sends the
// transfer reference; Admin/Cinema Staff then confirm it on the payment verification list.
export async function POST(request, context) {
  const { user, error } = await requirePermission(request, "payment:create-own");
  if (error) return error;
  if (!rateLimit(`pay:${user.id}`, 12, 10 * 60_000)) return jsonError("Too many payment attempts. Please wait a few minutes.", 429);
  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const method = body.method;
  const options = paymentConfig();
  if (!(method === "demo" && options.demo) && !(method === "promptpay" && options.promptpay)) return jsonError("Choose an available payment method.");
  const payerRef = method === "promptpay" ? cleanText(body.payerRef, 40).toUpperCase() : null;
  if (method === "promptpay" && payerRef.length < 4) return jsonError("Enter the transfer reference (at least 4 characters) from your banking app.");

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const booking = await lockBooking(connection, id);
    if (!booking || String(booking.user_id) !== String(user.id)) { await connection.rollback(); return jsonError("Booking not found.", 404); }
    if (booking.status !== "pending" || !(await holdIsIntact(connection, booking))) {
      if (booking.status === "pending") await releaseBooking(connection, id, "expired");
      await connection.commit();
      return jsonError("This seat hold expired. Start a new booking.", 409);
    }
    if (method === "demo") {
      await finalizePayment(connection, booking, { provider: "demo", transactionRef: `DEMO-${booking.reference}` });
      await writeAudit(connection, user.id, "payment.demo_paid", "booking", id, { amount: booking.total_amount });
      await connection.commit();
      return NextResponse.json({ booking: { id: booking.id, reference: booking.reference, status: "paid" } });
    }
    const minutes = verifyMinutes();
    await connection.execute(`UPDATE bookings SET expires_at = DATE_ADD(NOW(), INTERVAL ${minutes} MINUTE) WHERE id = ?`, [id]);
    await connection.execute(`UPDATE showtime_seats ss JOIN booking_seats bs ON bs.seat_id = ss.id
      SET ss.hold_expires_at = DATE_ADD(NOW(), INTERVAL ${minutes} MINUTE) WHERE bs.booking_id = ? AND ss.hold_booking_id = ?`, [id, id]);
    await connection.execute(`INSERT INTO payments (booking_id, provider, status, amount, payer_ref) VALUES (?, 'promptpay', 'verifying', ?, ?)
      ON DUPLICATE KEY UPDATE provider = 'promptpay', status = 'verifying', amount = VALUES(amount), payer_ref = VALUES(payer_ref)`, [id, booking.total_amount, payerRef]);
    await writeAudit(connection, user.id, "payment.promptpay_submitted", "booking", id, { amount: booking.total_amount, payerRef });
    await connection.commit();
    return NextResponse.json({ booking: { id: booking.id, reference: booking.reference, status: "pending", payment_status: "verifying" } });
  } catch {
    await connection.rollback();
    return jsonError("Could not complete the payment.", 500);
  } finally { connection.release(); }
}
