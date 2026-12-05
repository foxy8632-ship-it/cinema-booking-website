import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { cleanText, jsonError } from "@/lib/http";

export async function POST(request) {
  const { user, error } = await requirePermission(request, "review:create-own");
  if (error) return error;
  const body = await request.json().catch(() => ({}));
  const bookingId = Number(body.bookingId), stars = Number(body.stars), comment = cleanText(body.comment, 1200);
  if (!Number.isSafeInteger(bookingId) || !Number.isInteger(stars) || stars < 1 || stars > 5) return jsonError("Choose a rating between 1 and 5.");
  const [rows] = await pool.execute(`SELECT b.id, s.movie_id FROM bookings b JOIN showtimes s ON s.id = b.showtime_id
    WHERE b.id = ? AND b.user_id = ? AND b.status IN ('paid','checked_in') AND s.start_at <= NOW()`, [bookingId, user.id]);
  if (!rows[0]) return jsonError("A review is available after your own show has finished.", 403);
  try {
    const [created] = await pool.execute("INSERT INTO reviews (movie_id, booking_id, user_id, stars, comment) VALUES (?, ?, ?, ?, ?)", [rows[0].movie_id, bookingId, user.id, stars, comment]);
    await writeAudit(pool, user.id, "review.created", "review", created.insertId, { bookingId, stars });
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) { return err.code === "ER_DUP_ENTRY" ? jsonError("You have already reviewed this booking.", 409) : jsonError("Could not save the review.", 500); }
}
