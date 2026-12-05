import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { jsonError } from "@/lib/http";

export async function POST(request) {
  const { user, error } = await requirePermission(request, "*");
  if (error) return error;

  const body = await request.json().catch(() => ({}));
  const cinemaIds = Array.isArray(body.cinemaIds) ? body.cinemaIds.map(String) : null;
  if (!cinemaIds || cinemaIds.length > 500 || cinemaIds.some((id) => !/^\d+$/.test(id)) || new Set(cinemaIds).size !== cinemaIds.length) {
    return jsonError("Send a valid order for the cinema list.");
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [currentRows] = await connection.execute(
      "SELECT id FROM cinemas ORDER BY display_order, city, name, id FOR UPDATE",
    );
    const currentIds = currentRows.map((cinema) => String(cinema.id));
    const currentSet = new Set(currentIds);
    if (cinemaIds.length !== currentIds.length || cinemaIds.some((id) => !currentSet.has(id))) {
      await connection.rollback();
      return jsonError("The cinema list changed. Reload the page and try again.", 409);
    }

    for (const [index, cinemaId] of cinemaIds.entries()) {
      await connection.execute("UPDATE cinemas SET display_order = ? WHERE id = ?", [index + 1, cinemaId]);
    }
    await connection.execute(
      "INSERT INTO audit_logs (actor_user_id, action, resource_type, resource_id, details_json) VALUES (?, 'cinema.order_updated', 'cinema_list', 'all', ?)",
      [user.id, JSON.stringify({ cinemaIds })],
    );
    await connection.commit();
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (connection) await connection.rollback().catch(() => {});
    console.error("POST /api/admin/cinemas/reorder failed:", err);
    return jsonError("Could not save cinema order.", 500);
  } finally { connection?.release(); }
}
