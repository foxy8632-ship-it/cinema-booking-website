import { NextResponse } from "next/server";
import { pool } from "@/lib/db";

export async function GET(_request, context) {
  const { id } = await context.params;
  const [reviews] = await pool.execute(`SELECT r.stars, r.comment, r.created_at, u.fullname
    FROM reviews r JOIN users u ON u.id = r.user_id WHERE r.movie_id = ? AND r.status = 'published'
    ORDER BY r.created_at DESC LIMIT 50`, [id]);
  return NextResponse.json({ reviews });
}
