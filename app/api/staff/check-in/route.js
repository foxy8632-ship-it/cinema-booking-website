import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { cleanText, jsonError } from "@/lib/http";

export async function POST(request) {
  const { user, error } = await requirePermission(request, "ticket:validate");
  if (error) return error;
  if (!user.assigned_cinema_id) return jsonError("Ask an Admin to assign your cinema.", 403);
  const { reference } = await request.json().catch(() => ({}));
  const ref = cleanText(reference, 20).toUpperCase();
  if (!ref) return jsonError("Enter a booking reference.");
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(`SELECT b.id, b.reference, b.status, s.cinema_id, s.status AS showtime_status,
      TIMESTAMPDIFF(SECOND, NOW(), s.start_at) AS seconds_until_start, TIMESTAMPDIFF(SECOND, s.end_at, NOW()) AS seconds_after_end,
      m.title AS movie_title FROM bookings b JOIN showtimes s ON s.id = b.showtime_id
      JOIN movies m ON m.id = s.movie_id WHERE b.reference = ? FOR UPDATE`, [ref]);
    const booking = rows[0];
    if (!booking || String(user.assigned_cinema_id) !== String(booking.cinema_id)) { await connection.rollback(); return jsonError("Ticket not found for your assigned cinema.", 404); }
    if (booking.status !== "paid") { await connection.rollback(); return jsonError(booking.status === "checked_in" ? "This ticket has already been checked in." : "This ticket is not valid for entry.", 409); }
    if (booking.showtime_status !== "scheduled" || Number(booking.seconds_until_start) > 4 * 3600 || Number(booking.seconds_after_end) > 2 * 3600) { await connection.rollback(); return jsonError("Ticket check-in is only available from 4 hours before to 2 hours after the screening.", 409); }
    await connection.execute("UPDATE bookings SET status = 'checked_in', checked_in_at = NOW() WHERE id = ?", [booking.id]);
    const [seats] = await connection.execute("SELECT ss.row_label, ss.seat_number FROM booking_seats bs JOIN showtime_seats ss ON ss.id = bs.seat_id WHERE bs.booking_id = ? ORDER BY ss.row_label, ss.seat_number", [booking.id]);
    await writeAudit(connection, user.id, "ticket.checked_in", "booking", booking.id, { reference: ref });
    await connection.commit();
    return NextResponse.json({ booking: { ...booking, status: "checked_in", seats: seats.map((s) => `${s.row_label}${s.seat_number}`).join(", ") } });
  } catch { await connection.rollback(); return jsonError("Could not validate this ticket.", 500); }
  finally { connection.release(); }
}
