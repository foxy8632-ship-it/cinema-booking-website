import { pool } from "@/lib/db";

export async function getPublishedMovies(limit = 8) {
  const safeLimit = Math.min(Math.max(Number(limit) || 8, 1), 30);
  const [rows] = await pool.query(
    `SELECT id, title, slug, synopsis, genre, language, runtime_minutes,
            age_rating, poster_url, trailer_url, release_status
     FROM movies
     WHERE status = 'published'
     ORDER BY FIELD(release_status, 'now_showing', 'upcoming'), title
     LIMIT ${safeLimit}`,
  );
  return rows;
}
