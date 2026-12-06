import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { newReference, releaseExpiredHolds } from "@/lib/bookings";
import { rateLimit } from "@/lib/rate-limit";
import { jsonError } from "@/lib/http";
import { availabilityStatusSql, ensureShowtimeAvailabilitySchema } from "@/lib/showtime-availability";
import { ensureSeatLayoutSchema, parseStoredSeatLayout } from "@/lib/seat-layout-schema";

export async function POST(request) {
  const { user, error } = await requirePermission(request, "booking:create-own");
  if (error) return error;
  if (!rateLimit(`hold:${user.id}`, 20, 10 * 60_000)) return jsonError("Too many seat holds. Please wait a few minutes.", 429);
  const body = await request.json().catch(() => ({}));
  const showtimeId = Number(body.showtimeId);
  const seatIds = [...new Set((Array.isArray(body.seatIds) ? body.seatIds : []).map(Number).filter(Number.isSafeInteger))];
  if (!Number.isSafeInteger(showtimeId) || seatIds.length < 1 || seatIds.length > 8) return jsonError("Choose between 1 and 8 seats.");
  await ensureShowtimeAvailabilitySchema();
  await ensureSeatLayoutSchema();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await releaseExpiredHolds(connection, { force: true });
    const [shows] = await connection.execute(`SELECT s.id, (${availabilityStatusSql()}) AS availability_status FROM showtimes s JOIN movies m ON m.id = s.movie_id JOIN cinemas c ON c.id = s.cinema_id
      WHERE s.id = ? AND s.status = 'scheduled' AND s.start_at > NOW() AND m.status = 'published' AND c.status = 'active' FOR UPDATE`, [showtimeId]);
    if (!shows[0]) { await connection.rollback(); return jsonError("This showtime is no longer available.", 404); }
    if (shows[0].availability_status !== "booking_open") { await connection.rollback(); return jsonError("Bookings are not open for this showtime.", 409); }
    const [layoutRows] = await connection.execute("SELECT layout_json FROM showtime_seat_layouts WHERE showtime_id=?", [showtimeId]);
    const layout = parseStoredSeatLayout(layoutRows[0]?.layout_json);
    const categoryNames = new Map((layout?.categories || []).map((category) => [category.id, category.name]));
    const pairedCategories = new Set((layout?.categories || []).filter((category) => category.paired).map((category) => category.name));
    const pairBySeat = new Map();
    for (const row of layout?.rows || []) {
      const grouped = new Map();
      for (const seat of row.seats || []) {
        if (!(layout.categories || []).find((category) => category.id === seat.categoryId)?.paired) continue;
        const group = grouped.get(seat.categoryId) || [];
        group.push(seat);
        grouped.set(seat.categoryId, group);
      }
      for (const [categoryId, group] of grouped) {
        group.sort((a, b) => Number(a.position) - Number(b.position));
        for (let index = 0; index + 1 < group.length; index += 2) {
          pairBySeat.set(`${row.label}:${group[index].number}`, { rowLabel: row.label, seatNumber: Number(group[index + 1].number), categoryName: categoryNames.get(categoryId) });
          pairBySeat.set(`${row.label}:${group[index + 1].number}`, { rowLabel: row.label, seatNumber: Number(group[index].number), categoryName: categoryNames.get(categoryId) });
        }
      }
    }
    const marks = seatIds.map(() => "?").join(",");
    const [seats] = await connection.execute(`SELECT id,row_label,seat_number,category,price FROM showtime_seats WHERE showtime_id = ? AND id IN (${marks}) AND status = 'available' AND layout_active=1 FOR UPDATE`, [showtimeId, ...seatIds]);
    if (seats.length !== seatIds.length) { await connection.rollback(); return jsonError("One or more seats are no longer available. Refresh the map and choose again.", 409); }
    const selectedPositions = new Set(seats.map((seat) => `${seat.row_label}:${seat.seat_number}`));
    for (const seat of seats) {
      if (!pairedCategories.has(seat.category)) continue;
      const partner = pairBySeat.get(`${seat.row_label}:${seat.seat_number}`);
      if (!partner || partner.categoryName !== seat.category || !selectedPositions.has(`${partner.rowLabel}:${partner.seatNumber}`)) {
        await connection.rollback();
        return jsonError("Select both seats in each paired-seat group.", 409);
      }
    }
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
