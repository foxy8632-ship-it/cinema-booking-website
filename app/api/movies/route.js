import { NextResponse } from "next/server";
import { pool } from "@/lib/db";

export async function GET(request) {
  try {
    const status = new URL(request.url).searchParams.get("status");
    const params = ["published"];
    let sql = `SELECT id, title, slug, synopsis, genre, language, runtime_minutes, age_rating, poster_url, poster_crop_x, poster_crop_y, poster_zoom, trailer_url, release_status
      FROM movies WHERE status = ?`;
    if (["now_showing", "upcoming"].includes(status)) { sql += " AND release_status = ?"; params.push(status); }
    sql += " ORDER BY display_order, created_at DESC, title";
    const [movies] = await pool.execute(sql, params);
    return NextResponse.json({ movies }, { headers: { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=60" } });
  } catch (error) {
    console.error("GET /api/movies failed:", error);
    return NextResponse.json({ message: "Movie list is unavailable. Check that MySQL is running, the database schema was imported, and .env.local has the correct DB settings." }, { status: 503 });
  }
}
