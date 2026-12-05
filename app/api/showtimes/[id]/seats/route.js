import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { jsonError } from "@/lib/http";

export async function GET(_request, context) {
  const { id } = await context.params;
  const [shows] = await pool.execute(`SELECT s.id, s.movie_id, s.start_at, c.name AS cinema_name, a.name AS auditorium_name, m.title AS movie_title
    FROM showtimes s JOIN cinemas c ON c.id = s.cinema_id JOIN auditoriums a ON a.id = s.auditorium_id JOIN movies m ON m.id = s.movie_id
    WHERE s.id = ? AND s.status = 'scheduled' AND s.start_at > NOW() AND c.status = 'active' AND m.status = 'published'`, [id]);
  if (!shows[0]) return jsonError("This showtime is no longer available.", 404);
  const [seats] = await pool.execute(`SELECT id, row_label, seat_number, category, price,
      CASE WHEN status = 'held' AND hold_expires_at <= NOW() THEN 'available' ELSE status END AS display_status
    FROM showtime_seats WHERE showtime_id = ? ORDER BY row_label, seat_number`, [id]);
  return NextResponse.json({ showtime: shows[0], seats });
}
