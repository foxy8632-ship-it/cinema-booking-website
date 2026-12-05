import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { jsonError } from "@/lib/http";
import { writeAudit } from "@/lib/audit";

export async function POST(request) {
  const { user, error } = await requirePermission(request, "showtime:manage");
  if (error) return error;

  const body = await request.json().catch(() => ({}));
  const movieId = Number(body?.movieId);
  const mode = body?.mode;
  const cinemaIds = [...new Set(Array.isArray(body?.cinemaIds) ? body.cinemaIds.map(Number) : [])];
  if (!Number.isSafeInteger(movieId) || movieId < 1) return jsonError("Choose a movie.");
  if (!["all", "selected"].includes(mode)) return jsonError("Choose all cinemas or selected cinemas.");
  if (mode === "selected" && (!cinemaIds.length || cinemaIds.some((id) => !Number.isSafeInteger(id) || id < 1))) return jsonError("Select at least one valid cinema.");

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    if (mode === "selected") {
      const placeholders = cinemaIds.map(() => "?").join(",");
      const [cinemas] = await connection.execute(`SELECT id FROM cinemas WHERE id IN (${placeholders})`, cinemaIds);
      if (cinemas.length !== cinemaIds.length) { await connection.rollback(); return jsonError("One or more selected cinemas could not be found.", 404); }
    }

    const cinemaFilter = mode === "selected" ? ` AND cinema_id IN (${cinemaIds.map(() => "?").join(",")})` : "";
    const params = mode === "selected" ? [movieId, ...cinemaIds] : [movieId];
    const [showtimes] = await connection.execute(`SELECT id FROM showtimes
      WHERE movie_id = ? AND status = 'scheduled' AND start_at > NOW()${cinemaFilter} FOR UPDATE`, params);

    let cancelledCount = 0;
    let skippedCount = 0;
    for (const showtime of showtimes) {
      const [[checkedIn]] = await connection.execute("SELECT COUNT(*) AS n FROM bookings WHERE showtime_id = ? AND status = 'checked_in'", [showtime.id]);
      if (Number(checkedIn.n) > 0) { skippedCount++; continue; }

      const [bookings] = await connection.execute("SELECT id FROM bookings WHERE showtime_id = ? AND status IN ('pending','paid') FOR UPDATE", [showtime.id]);
      for (const booking of bookings) {
        await connection.execute("UPDATE bookings SET status = 'cancelled', cancel_reason = 'Showtime cancelled by cinema' WHERE id = ?", [booking.id]);
        await connection.execute("UPDATE payments SET status = 'refund_pending' WHERE booking_id = ? AND status = 'paid'", [booking.id]);
        await connection.execute("UPDATE payments SET status = 'failed' WHERE booking_id = ? AND status IN ('pending', 'verifying')", [booking.id]);
      }
      await connection.execute("UPDATE showtime_seats SET status = 'available', hold_booking_id = NULL, hold_expires_at = NULL WHERE showtime_id = ?", [showtime.id]);
      await connection.execute("UPDATE showtimes SET status = 'cancelled' WHERE id = ?", [showtime.id]);
      await writeAudit(connection, user.id, "showtime.cancelled", "showtime", showtime.id, { reason: "Bulk cancellation from admin showtimes" });
      cancelledCount++;
    }

    await connection.commit();
    return NextResponse.json({ cancelledCount, skippedCount, mode, cinemaCount: mode === "selected" ? cinemaIds.length : null });
  } catch {
    await connection.rollback();
    return jsonError("Could not remove the selected movie screenings.", 500);
  } finally {
    connection.release();
  }
}
