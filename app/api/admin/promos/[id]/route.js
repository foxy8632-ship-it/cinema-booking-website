import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { jsonError } from "@/lib/http";

export async function PATCH(request, context) {
  const { user, error } = await requirePermission(request, "*");
  if (error) return error;
  const { id } = await context.params;
  const { status } = await request.json().catch(() => ({}));
  if (!["active", "disabled"].includes(status)) return jsonError("Choose active or disabled.");
  const [result] = await pool.execute("UPDATE promo_codes SET status = ? WHERE id = ?", [status, id]);
  if (!result.affectedRows) return jsonError("Promo code not found.", 404);
  const connection = await pool.getConnection();
  try { await writeAudit(connection, user.id, `promo.${status}`, "promo", id); } finally { connection.release(); }
  return NextResponse.json({ ok: true });
}

// Used codes stay (bookings keep the code text); only never-used codes can be deleted.
export async function DELETE(request, context) {
  const { user, error } = await requirePermission(request, "*");
  if (error) return error;
  const { id } = await context.params;
  const [result] = await pool.execute("DELETE FROM promo_codes WHERE id = ? AND used_count = 0", [id]);
  if (!result.affectedRows) return jsonError("Only promo codes that were never used can be deleted. Disable it instead.", 409);
  const connection = await pool.getConnection();
  try { await writeAudit(connection, user.id, "promo.deleted", "promo", id); } finally { connection.release(); }
  return NextResponse.json({ ok: true });
}
