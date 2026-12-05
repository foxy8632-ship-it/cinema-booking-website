import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { pool } from "@/lib/db";
import { releaseExpiredHolds } from "@/lib/bookings";
import { jsonError } from "@/lib/http";

export async function GET(request) {
  try {
    const { error } = await requirePermission(request, "*");
    if (error) return error;
    await releaseExpiredHolds(pool);
    const [bookings] = await pool.execute(`SELECT b.id, b.reference, b.status, b.total_amount, b.created_at, b.cancel_reason,
        u.fullname AS customer_name, u.email AS customer_email, m.title AS movie_title, s.start_at,
        c.name AS cinema_name, a.name AS auditorium_name, p.status AS payment_status, p.provider AS payment_provider, b.promo_code, b.discount_amount,
        rd.decision AS refund_decision, rd.decided_at AS refund_decided_at, rd.note AS refund_note,
        (SELECT GROUP_CONCAT(CONCAT(ss.row_label, ss.seat_number) ORDER BY ss.row_label, ss.seat_number SEPARATOR ', ')
          FROM booking_seats bs JOIN showtime_seats ss ON ss.id = bs.seat_id WHERE bs.booking_id = b.id) AS seats
      FROM bookings b JOIN users u ON u.id = b.user_id JOIN showtimes s ON s.id = b.showtime_id
      JOIN movies m ON m.id = s.movie_id JOIN cinemas c ON c.id = s.cinema_id JOIN auditoriums a ON a.id = s.auditorium_id
      LEFT JOIN payments p ON p.booking_id = b.id LEFT JOIN refund_decisions rd ON rd.payment_id = p.id
      ORDER BY b.created_at DESC LIMIT 300`);
    return NextResponse.json({ bookings });
  } catch (error) {
    console.error("GET /api/admin/bookings failed:", error);
    if (error.code === "ER_NO_SUCH_TABLE" && String(error.message).includes("refund_decisions")) {
      return jsonError("Refund decision table is missing. Run database/migrations/001_refund_decisions.sql in MySQL Workbench, then reload this page.", 503);
    }
    return jsonError("Could not load bookings. Check the Next.js terminal for the database error.", 503);
  }
}
