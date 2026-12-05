import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { ensureShowtimeAvailabilitySchema } from "@/lib/showtime-availability";

export async function GET() {
  await ensureShowtimeAvailabilitySchema();
  const [cinemas] = await pool.execute(`SELECT c.id, c.name, c.city, c.address, c.photo_url,
      (SELECT COUNT(*) FROM showtimes s WHERE s.cinema_id = c.id AND s.status = 'scheduled' AND s.start_at > NOW() AND s.public_visibility=1 AND (s.announcement_at IS NULL OR s.announcement_at<=NOW())) AS upcoming_showtimes
    FROM cinemas c WHERE c.status = 'active' ORDER BY c.display_order, c.city, c.name, c.id`);
  return NextResponse.json({ cinemas });
}

