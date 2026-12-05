import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { releaseExpiredHolds } from "@/lib/bookings";

export async function GET(request) {
  const { user, error } = await requirePermission(request, "booking:read-own");
  if (error) return error;
  await releaseExpiredHolds(pool);
  const [bookings] = await pool.execute(`SELECT b.id, b.reference, b.status, b.total_amount, b.discount_amount, b.created_at,
      s.start_at, (s.start_at <= NOW()) AS is_past,
      GREATEST(TIMESTAMPDIFF(SECOND, NOW(), b.expires_at), 0) AS seconds_left,
      EXISTS(SELECT 1 FROM reviews r WHERE r.booking_id = b.id) AS reviewed,
      p.status AS payment_status, p.provider AS payment_provider,
      m.title AS movie_title, c.name AS cinema_name, a.name AS auditorium_name
    FROM bookings b JOIN showtimes s ON s.id = b.showtime_id JOIN movies m ON m.id = s.movie_id
    JOIN cinemas c ON c.id = s.cinema_id JOIN auditoriums a ON a.id = s.auditorium_id
    LEFT JOIN payments p ON p.booking_id = b.id
    WHERE b.user_id = ? ORDER BY s.start_at DESC LIMIT 200`, [user.id]);
  const bySeat = new Map(bookings.map((booking) => [booking.id, []]));
  if (bookings.length) {
    const marks = bookings.map(() => "?").join(",");
    const [seats] = await pool.execute(`SELECT bs.booking_id, ss.row_label, ss.seat_number, ss.category FROM booking_seats bs
      JOIN showtime_seats ss ON ss.id = bs.seat_id WHERE bs.booking_id IN (${marks}) ORDER BY ss.row_label, ss.seat_number`, bookings.map((booking) => booking.id));
    for (const seat of seats) bySeat.get(seat.booking_id)?.push({ row_label: seat.row_label, seat_number: seat.seat_number, category: seat.category });
  }
  for (const booking of bookings) {
    booking.seats = bySeat.get(booking.id) || [];
    booking.is_past = Number(booking.is_past) === 1;
    booking.reviewed = Number(booking.reviewed) === 1;
  }
  return NextResponse.json({ bookings });
}
