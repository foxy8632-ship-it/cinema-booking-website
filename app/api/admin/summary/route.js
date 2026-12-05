import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { releaseExpiredHolds } from "@/lib/bookings";

const PAID_AT = "COALESCE(p.paid_at, p.created_at)";

export async function GET(request) {
  const { error } = await requirePermission(request, "*");
  if (error) return error;
  await releaseExpiredHolds(pool);
  const [[counts], [daily], [topMovies], [methods]] = await Promise.all([
    pool.execute(`SELECT
        (SELECT COUNT(*) FROM users) AS users,
        (SELECT COUNT(*) FROM cinemas WHERE status = 'active') AS cinemas,
        (SELECT COUNT(*) FROM movies WHERE status = 'published') AS movies,
        (SELECT COUNT(*) FROM bookings b JOIN showtimes s ON s.id = b.showtime_id
          WHERE s.start_at > NOW() AND (b.status = 'paid' OR (b.status = 'pending' AND b.expires_at > NOW()))) AS bookings,
        (SELECT COUNT(*) FROM payments WHERE status = 'verifying') AS pending_payments,
        (SELECT COALESCE(SUM(amount), 0) FROM payments p WHERE p.status = 'paid' AND ${PAID_AT} >= CURDATE()) AS revenue_today,
        (SELECT COALESCE(SUM(amount), 0) FROM payments p WHERE p.status = 'paid') AS revenue_total`),
    pool.execute(`SELECT DATE(${PAID_AT}) AS day, COALESCE(SUM(p.amount), 0) AS revenue, COUNT(*) AS bookings
      FROM payments p WHERE p.status = 'paid' AND ${PAID_AT} >= DATE_SUB(CURDATE(), INTERVAL 6 DAY) GROUP BY DATE(${PAID_AT}) ORDER BY day`),
    pool.execute(`SELECT m.title, COUNT(DISTINCT b.id) AS bookings, COALESCE(SUM(p.amount), 0) AS revenue
      FROM payments p JOIN bookings b ON b.id = p.booking_id JOIN showtimes s ON s.id = b.showtime_id JOIN movies m ON m.id = s.movie_id
      WHERE p.status = 'paid' GROUP BY m.id, m.title ORDER BY revenue DESC LIMIT 5`),
    pool.execute(`SELECT p.provider AS method, COUNT(*) AS bookings, COALESCE(SUM(p.amount), 0) AS revenue
      FROM payments p WHERE p.status = 'paid' GROUP BY p.provider ORDER BY revenue DESC`),
  ]);
  const num = (v) => Number(v || 0);
  const c = counts[0];
  return NextResponse.json({ summary: {
    users: num(c.users), cinemas: num(c.cinemas), movies: num(c.movies), bookings: num(c.bookings),
    pending_payments: num(c.pending_payments), revenue_today: num(c.revenue_today), revenue_total: num(c.revenue_total),
    daily: daily.map((d) => ({ day: String(d.day).slice(0, 10), revenue: num(d.revenue), bookings: num(d.bookings) })),
    top_movies: topMovies.map((m) => ({ title: m.title, bookings: num(m.bookings), revenue: num(m.revenue) })),
    methods: methods.map((m) => ({ method: m.method, bookings: num(m.bookings), revenue: num(m.revenue) })),
  } });
}
