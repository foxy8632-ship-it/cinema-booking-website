import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { jsonError } from "@/lib/http";
import { normalizeCode } from "@/lib/promo";

export async function GET(request) {
  const { error } = await requirePermission(request, "*");
  if (error) return error;
  const [promos] = await pool.execute("SELECT id, code, discount_type, discount_value, min_amount, max_uses, used_count, expires_at, status FROM promo_codes ORDER BY created_at DESC LIMIT 200");
  return NextResponse.json({ promos });
}

export async function POST(request) {
  const { user, error } = await requirePermission(request, "*");
  if (error) return error;
  const b = await request.json().catch(() => ({}));
  const code = normalizeCode(b.code);
  const type = b.discountType === "fixed" ? "fixed" : "percent";
  const value = Number(b.discountValue);
  const minAmount = Number(b.minAmount || 0);
  const maxUses = b.maxUses === "" || b.maxUses == null ? null : Number(b.maxUses);
  const expires = /^\d{4}-\d{2}-\d{2}$/.test(b.expiresOn || "") ? `${b.expiresOn} 23:59:59` : null;
  if (code.length < 3) return jsonError("Code must have at least 3 letters or numbers.");
  if (!Number.isFinite(value) || value <= 0 || (type === "percent" && value > 90)) return jsonError(type === "percent" ? "Percent discount must be between 1 and 90." : "Enter a fixed discount above 0.");
  if (!Number.isFinite(minAmount) || minAmount < 0) return jsonError("Minimum order cannot be negative.");
  if (maxUses !== null && (!Number.isSafeInteger(maxUses) || maxUses < 1)) return jsonError("Max uses must be a whole number of at least 1.");
  try {
    const [result] = await pool.execute(`INSERT INTO promo_codes (code, discount_type, discount_value, min_amount, max_uses, expires_at) VALUES (?, ?, ?, ?, ?, ?)`, [code, type, value, minAmount, maxUses, expires]);
    const connection = await pool.getConnection();
    try { await writeAudit(connection, user.id, "promo.created", "promo", result.insertId, { code, type, value }); } finally { connection.release(); }
    return NextResponse.json({ id: result.insertId }, { status: 201 });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") return jsonError("That promo code already exists.", 409);
    if (err.code === "ER_NO_SUCH_TABLE") return jsonError("Promo table is missing. Run database/migrations/006_payments_promos.sql first.", 503);
    return jsonError("Could not create the promo code.", 500);
  }
}
