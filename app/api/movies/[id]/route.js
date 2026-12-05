import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { jsonError } from "@/lib/http";

export async function GET(_request, context) {
  const { id } = await context.params;
  const [rows] = await pool.execute(`SELECT id, title, slug, synopsis, genre, language, runtime_minutes,
      age_rating, poster_url, poster_crop_x, poster_crop_y, poster_zoom, trailer_url, release_status FROM movies WHERE id = ? AND status = 'published'`, [id]);
  return rows[0] ? NextResponse.json({ movie: rows[0] }) : jsonError("Movie not found.", 404);
}
