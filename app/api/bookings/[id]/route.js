import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { jsonError } from "@/lib/http";
import { paymentConfig, promptPayPayload } from "@/lib/payments";

export async function GET(request, context) {
  const { user, error } = await requireUser(request);
  if (error) return error;
  const { id } = await context.params;
  const [rows] = await pool.execute(`SELECT b.id, b.reference, b.user_id, b.status, b.total_amount, b.promo_code, b.discount_amount, b.expires_at,
      b.cancel_reason, b.checked_in_at, b.created_at, s.start_at, s.cinema_id, m.title AS movie_title, c.name AS cinema_name, a.name AS auditorium_name,
      GREATEST(TIMESTAMPDIFF(SECOND, NOW(), b.expires_at), 0) AS seconds_left,
      p.status AS payment_status, p.provider AS payment_provider, p.payer_ref
    FROM bookings b JOIN showtimes s ON s.id = b.showtime_id JOIN movies m ON m.id = s.movie_id
    JOIN cinemas c ON c.id = s.cinema_id JOIN auditoriums a ON a.id = s.auditorium_id
    LEFT JOIN payments p ON p.booking_id = b.id WHERE b.id = ?`, [id]);
  const booking = rows[0];
  if (!booking) return jsonError("Booking not found.", 404);
  if (user.role === "cinema_staff" && (!user.assigned_cinema_id || String(user.assigned_cinema_id) !== String(booking.cinema_id))) return jsonError("You cannot view bookings outside your assigned cinema.", 403);
  if (String(booking.user_id) !== String(user.id) && !can(user.role, "booking:read-service") && user.role !== "admin") return jsonError("You cannot view this booking.", 403);
  const [seats] = await pool.execute(`SELECT ss.row_label, ss.seat_number, ss.category, bs.price_snapshot AS price
    FROM booking_seats bs JOIN showtime_seats ss ON ss.id = bs.seat_id WHERE bs.booking_id = ? ORDER BY ss.row_label, ss.seat_number`, [id]);
  const payable = booking.status === "pending" && Number(booking.seconds_left) > 0 && String(booking.user_id) === String(user.id);
  const options = paymentConfig();
  return NextResponse.json({ booking: {
    ...booking,
    seats,
    subtotal: seats.reduce((sum, seat) => sum + Number(seat.price), 0),
    payment_options: payable ? options : null,
    promptpay_payload: payable && options.promptpay ? promptPayPayload(booking.total_amount) : null,
  } });
}
