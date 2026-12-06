import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { ensureScreenTypeCatalog } from "@/lib/screen-type-catalog";
import { ensureSeatLayoutSchema } from "@/lib/seat-layout-schema";
import { availabilityStatusSql, ensureShowtimeAvailabilitySchema } from "@/lib/showtime-availability";

export async function GET(_request, context) {
  try {
    await ensureScreenTypeCatalog();
    await ensureSeatLayoutSchema();
    await ensureShowtimeAvailabilitySchema();
    const { id } = await context.params;
    const [showtimes] = await pool.execute(`SELECT s.id, s.movie_id, s.start_at, DATE_FORMAT(s.start_at,'%Y-%m-%d') AS screening_date, s.public_visibility, s.manual_booking_enabled, s.announcement_at, s.booking_opens_at, s.booking_closes_at,
      (${availabilityStatusSql()}) AS availability_status, CASE WHEN (${availabilityStatusSql()})='booking_open' THEN 1 ELSE 0 END AS can_book,
      c.name AS cinema_name, c.city, c.photo_url AS cinema_photo_url,
      a.name AS auditorium_name, a.screen_type, st.name AS screen_type_name, MIN(ss.price) AS min_price
    FROM showtimes s JOIN cinemas c ON c.id = s.cinema_id JOIN auditoriums a ON a.id = s.auditorium_id
    LEFT JOIN screen_types st ON st.id = a.screen_type
    JOIN showtime_seats ss ON ss.showtime_id = s.id AND ss.layout_active=1
    JOIN movies m ON m.id = s.movie_id
    WHERE s.movie_id = ? AND s.status = 'scheduled' AND s.start_at > NOW() AND s.public_visibility=1 AND (s.announcement_at IS NULL OR s.announcement_at<=NOW()) AND c.status = 'active' AND m.status = 'published'
    GROUP BY s.id, s.movie_id, s.start_at, DATE_FORMAT(s.start_at,'%Y-%m-%d'), s.public_visibility, s.manual_booking_enabled, s.announcement_at, s.booking_opens_at, s.booking_closes_at, c.name, c.city, c.photo_url, a.name, a.screen_type, st.name ORDER BY s.start_at`, [id]);
    return NextResponse.json({ showtimes });
  } catch (error) {
    console.error("GET /api/movies/[id]/showtimes failed:", error);
    return NextResponse.json({ message: "Showtimes are temporarily unavailable. Please try again later." }, { status: 503 });
  }
}
