import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { pool } from "@/lib/db";
import { ensureSeatLayoutSchema } from "@/lib/seat-layout-schema";
import { availabilityStatusSql, ensureShowtimeAvailabilitySchema } from "@/lib/showtime-availability";

export async function GET(request) {
  const { user, error } = await requirePermission(request, "showtime:read-assigned");
  if (error) return error;
  if (!user.assigned_cinema_id) return NextResponse.json({ message: "Ask an Admin to assign your cinema." }, { status: 403 });
  await ensureSeatLayoutSchema();
  await ensureShowtimeAvailabilitySchema();
  const [showtimes] = await pool.execute(`SELECT s.id, s.start_at, m.title AS movie_title, c.name AS cinema_name, c.id AS cinema_id,
      a.name AS auditorium_name, (SELECT COUNT(*) FROM showtime_seats ss WHERE ss.showtime_id = s.id AND ss.layout_active=1
        AND (ss.status = 'available' OR (ss.status = 'held' AND ss.hold_expires_at <= NOW()))) AS available_seats
    FROM showtimes s JOIN movies m ON m.id = s.movie_id JOIN cinemas c ON c.id = s.cinema_id JOIN auditoriums a ON a.id = s.auditorium_id
    WHERE s.status = 'scheduled' AND s.start_at > NOW() AND (${availabilityStatusSql()})='booking_open' AND s.cinema_id = ? AND c.status = 'active' ORDER BY s.start_at LIMIT 30`, [user.assigned_cinema_id]);
  return NextResponse.json({ showtimes });
}
