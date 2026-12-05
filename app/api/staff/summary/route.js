import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { pool } from "@/lib/db";

export async function GET(request) {
  const { user, error } = await requirePermission(request, "report:read-shift");
  if (error) return error;
  if (!user.assigned_cinema_id) return NextResponse.json({ message: "Ask an Admin to assign your cinema." }, { status: 403 });
  const [rows] = await pool.execute(`SELECT p.provider AS method, COUNT(*) AS bookings, COALESCE(SUM(p.amount), 0) AS amount
    FROM bookings b JOIN showtimes s ON s.id = b.showtime_id JOIN payments p ON p.booking_id = b.id AND p.status = 'paid'
    WHERE b.created_by_user_id = ? AND s.cinema_id = ? AND b.created_at >= CURDATE() GROUP BY p.provider`, [user.id, user.assigned_cinema_id]);
  const summary = { bookings: 0, amount: 0, methods: rows.map((r) => ({ method: r.method, bookings: Number(r.bookings), amount: Number(r.amount) })) };
  for (const r of summary.methods) { summary.bookings += r.bookings; summary.amount += r.amount; }
  return NextResponse.json({ summary });
}
