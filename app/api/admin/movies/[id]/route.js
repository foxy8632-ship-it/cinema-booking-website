import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { cleanText, jsonError, slugify } from "@/lib/http";
import { normalizePosterCrop } from "@/lib/poster-crop";

export async function PATCH(request, context) {
  const { user, error } = await requirePermission(request, "*");
  if (error) return error;
  const { id } = await context.params;
  const b = await request.json().catch(() => ({}));
  const [found] = await pool.execute("SELECT id, release_status, display_order, status FROM movies WHERE id = ?", [id]);
  if (!found[0]) return jsonError("Movie not found.", 404);
  const status = ["draft", "published", "archived"].includes(b.status) ? b.status : "draft";
  const release = ["now_showing", "upcoming"].includes(b.release_status) ? b.release_status : "upcoming";
  const crop = normalizePosterCrop(b);
  try {
    let displayOrder = Number(found[0].display_order);
    if (status === "published" && (found[0].status !== "published" || found[0].release_status !== release)) {
      const [[next]] = await pool.execute("SELECT COALESCE(MAX(display_order), 0) + 1 AS next_order FROM movies WHERE release_status = ? AND status = 'published'", [release]);
      displayOrder = Number(next.next_order);
    }
    await pool.execute(`UPDATE movies SET title = ?, slug = ?, synopsis = ?, genre = ?, language = ?, runtime_minutes = ?, age_rating = ?, poster_url = ?, poster_crop_x = ?, poster_crop_y = ?, poster_zoom = ?, trailer_url = ?, release_status = ?, display_order = ?, status = ? WHERE id = ?`, [
      cleanText(b.title, 180) || "Untitled", slugify(b.slug || b.title), cleanText(b.description ?? b.synopsis, 5000), cleanText(b.genre, 100), cleanText(b.language, 80), Number(b.runtime_minutes) || null, cleanText(b.age_rating, 20), cleanText(b.poster_url, 500) || null, crop.poster_crop_x, crop.poster_crop_y, crop.poster_zoom, cleanText(b.trailer_url, 500) || null, release, displayOrder, status, id,
    ]);
    await pool.execute("INSERT INTO audit_logs (actor_user_id, action, resource_type, resource_id) VALUES (?, 'movie.updated', 'movie', ?)", [user.id, String(id)]);
    return NextResponse.json({ ok: true });
  } catch { return jsonError("Could not update movie. Check that its slug is unique.", 409); }
}

export async function DELETE(request, context) {
  const { user, error } = await requirePermission(request, "*");
  if (error) return error;
  const { id } = await context.params;
  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [movies] = await connection.execute("SELECT id, title FROM movies WHERE id = ? FOR UPDATE", [id]);
    if (!movies[0]) { await connection.rollback(); return jsonError("Movie not found.", 404); }
    const [showtimes] = await connection.execute("SELECT id FROM showtimes WHERE movie_id = ? FOR UPDATE", [id]);
    const showtimeIds = showtimes.map((showtime) => showtime.id);
    let bookingIds = [];
    if (showtimeIds.length) {
      const showtimeMarks = showtimeIds.map(() => "?").join(",");
      const [bookings] = await connection.execute(`SELECT id FROM bookings WHERE showtime_id IN (${showtimeMarks}) FOR UPDATE`, showtimeIds);
      bookingIds = bookings.map((booking) => booking.id);
    }

    const [[reviewCount]] = await connection.execute("SELECT COUNT(*) AS n FROM reviews WHERE movie_id = ?", [id]);
    if (bookingIds.length) {
      const bookingMarks = bookingIds.map(() => "?").join(",");
      await connection.execute(`DELETE FROM reviews WHERE booking_id IN (${bookingMarks})`, bookingIds);
      await connection.execute(`DELETE FROM payments WHERE booking_id IN (${bookingMarks})`, bookingIds);
      await connection.execute(`DELETE FROM booking_seats WHERE booking_id IN (${bookingMarks})`, bookingIds);
      await connection.execute(`DELETE FROM bookings WHERE id IN (${bookingMarks})`, bookingIds);
    }
    await connection.execute("DELETE FROM reviews WHERE movie_id = ?", [id]);
    if (showtimeIds.length) {
      const showtimeMarks = showtimeIds.map(() => "?").join(",");
      await connection.execute(`DELETE FROM showtime_seats WHERE showtime_id IN (${showtimeMarks})`, showtimeIds);
      await connection.execute(`DELETE FROM showtimes WHERE id IN (${showtimeMarks})`, showtimeIds);
    }
    await connection.execute("DELETE FROM movies WHERE id = ?", [id]);
    await connection.execute("INSERT INTO audit_logs (actor_user_id, action, resource_type, resource_id, details_json) VALUES (?, 'movie.deleted', 'movie', ?, ?)", [user.id, String(id), JSON.stringify({ title: movies[0].title, showtimesDeleted: showtimeIds.length, bookingsDeleted: bookingIds.length, reviewsDeleted: Number(reviewCount.n) })]);
    await connection.commit();
    return NextResponse.json({ ok: true, deleted: { showtimes: showtimeIds.length, bookings: bookingIds.length, reviews: Number(reviewCount.n) } });
  } catch (err) {
    if (connection) await connection.rollback().catch(() => {});
    console.error("DELETE /api/admin/movies failed:", err);
    return jsonError(err.code === "ER_ROW_IS_REFERENCED_2" ? "This movie is in use. Archive it to keep its booking history." : "Could not delete this movie.", 409);
  } finally { connection?.release(); }
}
