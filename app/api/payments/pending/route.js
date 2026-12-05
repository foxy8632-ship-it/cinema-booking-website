import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { releaseExpiredHolds } from "@/lib/bookings";
import { jsonError } from "@/lib/http";

// PromptPay transfers waiting for a human check. Admin sees every cinema; Cinema Staff only their own.
export async function GET(request) {
  const { user, error } = await requirePermission(request, "payment:verify");
  if (error) return error;
  const scoped = user.role !== "admin";
  if (scoped && !user.assigned_cinema_id) return jsonError("Ask an Admin to assign your cinema.", 403);
  await releaseExpiredHolds(pool);
  const [payments] = await pool.execute(`SELECT b.id AS booking_id, b.reference, b.total_amount, p.payer_ref, p.created_at,
      u.fullname AS customer_name, m.title AS movie_title, s.start_at, c.name AS cinema_name,
      GREATEST(TIMESTAMPDIFF(SECOND, NOW(), b.expires_at), 0) AS seconds_left,
      (SELECT GROUP_CONCAT(CONCAT(ss.row_label, ss.seat_number) ORDER BY ss.row_label, ss.seat_number SEPARATOR ', ')
        FROM booking_seats bs JOIN showtime_seats ss ON ss.id = bs.seat_id WHERE bs.booking_id = b.id) AS seats
    FROM payments p JOIN bookings b ON b.id = p.booking_id JOIN users u ON u.id = b.user_id
    JOIN showtimes s ON s.id = b.showtime_id JOIN movies m ON m.id = s.movie_id JOIN cinemas c ON c.id = s.cinema_id
    WHERE p.status = 'verifying' AND b.status = 'pending' ${scoped ? "AND s.cinema_id = ?" : ""}
    ORDER BY p.created_at LIMIT 50`, scoped ? [user.assigned_cinema_id] : []);
  return NextResponse.json({ payments });
}
