import { requirePermission } from "@/lib/auth";
import { pool } from "@/lib/db";
import { jsonError } from "@/lib/http";

const cell = (value) => {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`; // stop spreadsheet formula injection
  return `"${text.replaceAll('"', '""')}"`;
};

// GET /api/admin/bookings/export?from=YYYY-MM-DD&to=YYYY-MM-DD  (defaults to the last 30 days)
export async function GET(request) {
  const { error } = await requirePermission(request, "*");
  if (error) return error;
  const params = new URL(request.url).searchParams;
  const valid = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || "");
  const from = valid(params.get("from")) ? params.get("from") : null;
  const to = valid(params.get("to")) ? params.get("to") : null;
  const [rows] = await pool.execute(`SELECT b.reference, b.created_at, u.fullname, u.email, m.title, c.name AS cinema, s.start_at,
      b.status, b.promo_code, b.discount_amount, b.total_amount, p.provider, p.status AS payment_status, p.payer_ref
    FROM bookings b JOIN users u ON u.id = b.user_id JOIN showtimes s ON s.id = b.showtime_id
    JOIN movies m ON m.id = s.movie_id JOIN cinemas c ON c.id = s.cinema_id LEFT JOIN payments p ON p.booking_id = b.id
    WHERE b.created_at >= COALESCE(?, DATE_SUB(CURDATE(), INTERVAL 30 DAY)) AND b.created_at < DATE_ADD(COALESCE(?, CURDATE()), INTERVAL 1 DAY)
    ORDER BY b.created_at DESC LIMIT 5000`, [from, to]).catch(() => [null]);
  if (!rows) return jsonError("Could not export bookings.", 503);
  const head = ["reference", "created_at", "customer", "email", "movie", "cinema", "show_time", "booking_status", "promo", "discount", "total", "payment_method", "payment_status", "payer_ref"];
  const lines = [head.join(",")].concat(rows.map((r) => [r.reference, r.created_at, r.fullname, r.email, r.title, r.cinema, r.start_at, r.status, r.promo_code, r.discount_amount, r.total_amount, r.provider, r.payment_status, r.payer_ref].map(cell).join(",")));
  return new Response(`\uFEFF${lines.join("\r\n")}`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="bookings-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" } });
}
