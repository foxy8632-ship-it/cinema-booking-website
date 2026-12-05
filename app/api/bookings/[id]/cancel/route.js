import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { cleanText, jsonError } from "@/lib/http";
import { getBookingCancellationHours } from "@/lib/booking-policy";

export async function POST(request, context) {
  const { user, error } = await requirePermission(request, "booking:cancel-own");
  if (error) return error;
  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const reason = cleanText(body.reason, 500);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(`SELECT b.*, s.start_at, TIMESTAMPDIFF(SECOND, NOW(), s.start_at) AS seconds_until_show
      FROM bookings b JOIN showtimes s ON s.id = b.showtime_id WHERE b.id = ? FOR UPDATE`, [id]);
    const booking = rows[0];
    if (!booking || String(booking.user_id) !== String(user.id)) { await connection.rollback(); return jsonError("Booking not found.", 404); }
    const cutoff = getBookingCancellationHours();
    if (!["pending", "paid"].includes(booking.status) || (booking.status === "paid" && Number(booking.seconds_until_show) < cutoff * 3600)) {
      await connection.rollback(); return jsonError(`Only pending or paid tickets can be cancelled at least ${cutoff} hours before the show.`, 409);
    }
    await connection.execute("UPDATE bookings SET status = 'cancelled', cancel_reason = ? WHERE id = ?", [reason || null, id]);
    await connection.execute("UPDATE showtime_seats SET status = 'available', hold_booking_id = NULL, hold_expires_at = NULL WHERE hold_booking_id = ?", [id]);
    await connection.execute("UPDATE showtime_seats ss JOIN booking_seats bs ON bs.seat_id = ss.id SET ss.status = 'available', ss.hold_booking_id = NULL, ss.hold_expires_at = NULL WHERE bs.booking_id = ?", [id]);
    await connection.execute("UPDATE payments SET status = 'refund_pending' WHERE booking_id = ? AND status = 'paid'", [id]);
    await connection.execute("UPDATE payments SET status = 'failed' WHERE booking_id = ? AND status IN ('pending', 'verifying')", [id]);
    await writeAudit(connection, user.id, "booking.cancelled", "booking", id, { reason });
    await connection.commit();
    return NextResponse.json({ ok: true });
  } catch (err) { await connection.rollback(); console.error("POST /api/bookings/[id]/cancel failed:", err); return jsonError("Could not cancel this booking.", 500); }
  finally { connection.release(); }
}
