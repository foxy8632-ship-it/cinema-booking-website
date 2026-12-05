import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { jsonError } from "@/lib/http";

export async function POST(request) {
  const { user, error } = await requirePermission(request, "*");
  if (error) return error;

  const body = await request.json().catch(() => ({}));
  const releaseStatus = ["now_showing", "upcoming"].includes(body.releaseStatus) ? body.releaseStatus : null;
  const movieIds = Array.isArray(body.movieIds) ? body.movieIds.map(String) : null;
  if (!releaseStatus || !movieIds || movieIds.length > 1000 || movieIds.some((id) => !/^\d+$/.test(id)) || new Set(movieIds).size !== movieIds.length) {
    return jsonError("Send a valid movie order for one release category.");
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [currentRows] = await connection.execute(
      "SELECT id FROM movies WHERE release_status = ? AND status = 'published' ORDER BY display_order, created_at DESC, title FOR UPDATE",
      [releaseStatus],
    );
    const currentIds = currentRows.map((movie) => String(movie.id));
    const currentSet = new Set(currentIds);
    if (movieIds.length !== currentIds.length || movieIds.some((id) => !currentSet.has(id))) {
      await connection.rollback();
      return jsonError("The movie list changed. Reload the page and try again.", 409);
    }

    for (const [index, movieId] of movieIds.entries()) {
      await connection.execute(
        "UPDATE movies SET display_order = ? WHERE id = ? AND release_status = ? AND status = 'published'",
        [index + 1, movieId, releaseStatus],
      );
    }
    await connection.execute(
      "INSERT INTO audit_logs (actor_user_id, action, resource_type, resource_id, details_json) VALUES (?, 'movie.order_updated', 'movie_list', ?, ?)",
      [user.id, releaseStatus, JSON.stringify({ movieIds })],
    );
    await connection.commit();
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (connection) await connection.rollback().catch(() => {});
    console.error("POST /api/admin/movies/reorder failed:", err);
    return jsonError("Could not save the movie order.", 500);
  } finally { connection?.release(); }
}
