import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { jsonError } from "@/lib/http";
import { ensureSeatLayoutSchema, parseStoredSeatLayout } from "@/lib/seat-layout-schema";
import { availabilityStatusSql, ensureShowtimeAvailabilitySchema } from "@/lib/showtime-availability";

export async function GET(_request,context){
 const {id}=await context.params;
 try{
  await ensureSeatLayoutSchema();
  await ensureShowtimeAvailabilitySchema();
  const [shows]=await pool.execute(`SELECT s.id,s.movie_id,s.start_at,s.booking_opens_at,s.booking_closes_at,s.announcement_at,
   (${availabilityStatusSql()}) AS availability_status,CASE WHEN (${availabilityStatusSql()})='booking_open' THEN 1 ELSE 0 END AS can_book,
   c.name AS cinema_name,a.name AS auditorium_name,m.title AS movie_title
   FROM showtimes s JOIN cinemas c ON c.id=s.cinema_id JOIN auditoriums a ON a.id=s.auditorium_id JOIN movies m ON m.id=s.movie_id
   WHERE s.id=? AND s.status='scheduled' AND s.start_at>NOW() AND s.public_visibility=1 AND (s.announcement_at IS NULL OR s.announcement_at<=NOW()) AND c.status='active' AND m.status='published'`,[id]);
  if(!shows[0])return jsonError("This showtime is no longer available.",404);
  const [seats]=await pool.execute(`SELECT id,row_label,seat_number,category,price,category_color,
    CASE WHEN layout_row=0 THEN 0 ELSE layout_row END AS layout_row,
    CASE WHEN layout_column=0 THEN seat_number ELSE layout_column END AS layout_column,
    CASE WHEN status='held' AND hold_expires_at<=NOW() THEN 'available' ELSE status END AS display_status
    FROM showtime_seats WHERE showtime_id=? AND layout_active=1 ORDER BY layout_row,row_label,layout_column,seat_number`,[id]);
  const [savedLayout]=await pool.execute("SELECT layout_json FROM showtime_seat_layouts WHERE showtime_id=?",[id]);
  return NextResponse.json({showtime:{...shows[0],can_book:Number(shows[0].can_book)===1},seats,layout:parseStoredSeatLayout(savedLayout[0]?.layout_json)});
 }catch{return jsonError("Could not load the seat map.",500)}
}
