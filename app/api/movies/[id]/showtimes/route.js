import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { ensureScreenTypeCatalog } from "@/lib/screen-type-catalog";

export async function GET(_request, context) {
  try {
    await ensureScreenTypeCatalog();
    const { id } = await context.params;
    const [showtimes] = await pool.execute(`SELECT s.id, s.movie_id, s.start_at, c.name AS cinema_name, c.city, c.photo_url AS cinema_photo_url,
      a.name AS auditorium_name, a.screen_type, st.name AS screen_type_name, MIN(ss.price) AS min_price
    FROM showtimes s JOIN cinemas c ON c.id = s.cinema_id JOIN auditoriums a ON a.id = s.auditorium_id
    LEFT JOIN screen_types st ON st.id = a.screen_type
    JOIN showtime_seats ss ON ss.showtime_id = s.id
    JOIN movies m ON m.id = s.movie_id
    WHERE s.movie_id = ? AND s.status = 'scheduled' AND s.start_at > NOW() AND c.status = 'active' AND m.status = 'published'
    GROUP BY s.id, s.movie_id, s.start_at, c.name, c.city, c.photo_url, a.name, a.screen_type, st.name ORDER BY s.start_at`, [id]);
    return NextResponse.json({ showtimes });
  } catch (error) {
    console.error("GET /api/movies/[id]/showtimes failed:", error);
    return NextResponse.json({ message: "Showtimes are temporarily unavailable. Please try again later." }, { status: 503 });
  }
}

