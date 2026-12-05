import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { cleanText, jsonError, slugify } from "@/lib/http";
import { normalizePosterCrop } from "@/lib/poster-crop";

export async function GET(request) {
  const { error } = await requirePermission(request, "*");
  if (error) return error;
  const [movies] = await pool.execute("SELECT * FROM movies ORDER BY FIELD(release_status, 'now_showing', 'upcoming'), display_order, created_at DESC, title");
  return NextResponse.json({ movies });
}

export async function POST(request) {
  const { user, error } = await requirePermission(request, "*");
  if (error) return error;
  const b = await request.json().catch(() => ({}));
  const title = cleanText(b.title, 180);
  if (!title) return jsonError("Movie title is required.");
  const slug = slugify(b.slug || title);
  const release = ["now_showing", "upcoming"].includes(b.release_status) ? b.release_status : "upcoming";
  const status = ["draft", "published"].includes(b.status) ? b.status : "draft";
  const crop = normalizePosterCrop(b);
  try {
    const [[order]] = await pool.execute("SELECT COALESCE(MAX(display_order), 0) + 1 AS next_order FROM movies WHERE release_status = ? AND status = 'published'", [release]);
    const [result] = await pool.execute(`INSERT INTO movies (title, slug, synopsis, genre, language, runtime_minutes, age_rating, poster_url, poster_crop_x, poster_crop_y, poster_zoom, trailer_url, release_status, display_order, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [title, slug, cleanText(b.description ?? b.synopsis, 5000), cleanText(b.genre, 100), cleanText(b.language, 80), Number(b.runtime_minutes) || null, cleanText(b.age_rating, 20), cleanText(b.poster_url, 500) || null, crop.poster_crop_x, crop.poster_crop_y, crop.poster_zoom, cleanText(b.trailer_url, 500) || null, release, status === "published" ? order.next_order : 0, status]);
    await pool.execute("INSERT INTO audit_logs (actor_user_id, action, resource_type, resource_id) VALUES (?, 'movie.created', 'movie', ?)", [user.id, String(result.insertId)]);
    return NextResponse.json({ id: result.insertId }, { status: 201 });
  } catch (err) { return jsonError(err.code === "ER_DUP_ENTRY" ? "That movie slug is already in use." : "Could not save movie.", err.code === "ER_DUP_ENTRY" ? 409 : 500); }
}
