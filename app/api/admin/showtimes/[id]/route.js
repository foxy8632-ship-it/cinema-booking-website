import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { pool } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { jsonError } from "@/lib/http";

export async function PATCH(request, context) {
  const { user, error } = await requirePermission(request, "showtime:manage");
  if (error) return error;
  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  if (!["cancelled", "completed"].includes(body.status)) return jsonError("Choose cancelled or completed.");
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [shows] = await connection.execute("SELECT id, status, start_at, end_at FROM showtimes WHERE id = ? FOR UPDATE", [id]);
    if (!shows[0]) { await connection.rollback(); return jsonError("Showtime not found.", 404); }
    if (shows[0].status !== "scheduled") { await connection.rollback(); return jsonError("Only scheduled showtimes can be changed.", 409); }
    if (body.status === "cancelled") {
      const [future] = await connection.execute("SELECT start_at > NOW() AS is_future FROM showtimes WHERE id = ?", [id]);
      if (Number(future[0].is_future) !== 1) { await connection.rollback(); return jsonError("A screening that has started cannot be cancelled here.", 409); }
      const [[checkedIn]] = await connection.execute("SELECT COUNT(*) AS n FROM bookings WHERE showtime_id = ? AND status = 'checked_in'", [id]);
      if (Number(checkedIn.n) > 0) { await connection.rollback(); return jsonError("This screening already has checked-in tickets and cannot be cancelled.", 409); }
      const [bookings] = await connection.execute("SELECT id FROM bookings WHERE showtime_id = ? AND status IN ('pending','paid') FOR UPDATE", [id]);
      for (const booking of bookings) {
        await connection.execute("UPDATE bookings SET status = 'cancelled', cancel_reason = 'Showtime cancelled by cinema' WHERE id = ?", [booking.id]);
        await connection.execute("UPDATE payments SET status = 'refund_pending' WHERE booking_id = ? AND status = 'paid'", [booking.id]);
        await connection.execute("UPDATE payments SET status = 'failed' WHERE booking_id = ? AND status IN ('pending', 'verifying')", [booking.id]);
      }
      await connection.execute("UPDATE showtime_seats SET status = 'available', hold_booking_id = NULL, hold_expires_at = NULL WHERE showtime_id = ?", [id]);
    } else {
      const [finished] = await connection.execute("SELECT end_at <= NOW() AS is_finished FROM showtimes WHERE id = ?", [id]);
      if (Number(finished[0].is_finished) !== 1) { await connection.rollback(); return jsonError("A showtime can be marked completed only after its scheduled end.", 409); }
    }
    await connection.execute("UPDATE showtimes SET status = ? WHERE id = ?", [body.status, id]);
    await writeAudit(connection, user.id, `showtime.${body.status}`, "showtime", id, {});
    await connection.commit();
    return NextResponse.json({ ok: true });
  } catch { await connection.rollback(); return jsonError("Could not update showtime.", 500); }
  finally { connection.release(); }
}
