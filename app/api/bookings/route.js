import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { newReference, releaseExpiredHolds } from "@/lib/bookings";
import { rateLimit } from "@/lib/rate-limit";
import { jsonError } from "@/lib/http";

export async function POST(request) {
  const { user, error } = await requirePermission(request, "booking:create-own");
  if (error) return error;
  if (!rateLimit(`hold:${user.id}`, 20, 10 * 60_000)) return jsonError("Too many seat holds. Please wait a few minutes.", 429);
  const body = await request.json().catch(() => ({}));
  const showtimeId = Number(body.showtimeId);
  const seatIds = [...new Set((Array.isArray(body.seatIds) ? body.seatIds : []).map(Number).filter(Number.isSafeInteger))];
  if (!Number.isSafeInteger(showtimeId) || seatIds.length < 1 || seatIds.length > 8) return jsonError("Choose between 1 and 8 seats.");
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await releaseExpiredHolds(connection, { force: true });
    const [shows] = await connection.execute(`SELECT s.id FROM showtimes s JOIN movies m ON m.id = s.movie_id JOIN cinemas c ON c.id = s.cinema_id
      WHERE s.id = ? AND s.status = 'scheduled' AND s.start_at > NOW() AND m.status = 'published' AND c.status = 'active' FOR UPDATE`, [showtimeId]);
    if (!shows[0]) { await connection.rollback(); return jsonError("This showtime is no longer available.", 404); }
    const marks = seatIds.map(() => "?").join(",");
    const [seats] = await connection.execute(`SELECT id, price FROM showtime_seats WHERE showtime_id = ? AND id IN (${marks}) AND status = 'available' FOR UPDATE`, [showtimeId, ...seatIds]);
    if (seats.length !== seatIds.length) { await connection.rollback(); return jsonError("One or more seats are no longer available. Refresh the map and choose again.", 409); }
    const total = seats.reduce((sum, seat) => sum + Number(seat.price), 0);
    const reference = newReference();
    const [created] = await connection.execute(`INSERT INTO bookings (reference, user_id, showtime_id, status, total_amount, expires_at)
      VALUES (?, ?, ?, 'pending', ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE))`, [reference, user.id, showtimeId, total]);
    const bookingId = created.insertId;
    for (const seat of seats) {
      await connection.execute("INSERT INTO booking_seats (booking_id, seat_id, price_snapshot) VALUES (?, ?, ?)", [bookingId, seat.id, seat.price]);
    }
    await connection.execute(`UPDATE showtime_seats SET status = 'held', hold_booking_id = ?, hold_expires_at = DATE_ADD(NOW(), INTERVAL 10 MINUTE)
      WHERE id IN (${marks})`, [bookingId, ...seatIds]);
    await writeAudit(connection, user.id, "booking.created", "booking", bookingId, { showtimeId, seatIds });
    await connection.commit();
    return NextResponse.json({ booking: { id: bookingId, reference, total_amount: total } }, { status: 201 });
  } catch {
    await connection.rollback();
    return jsonError("Could not hold those seats. Please try again.", 500);
  } finally { connection.release(); }
}
