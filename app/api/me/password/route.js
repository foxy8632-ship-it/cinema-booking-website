import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { jsonError } from "@/lib/http";

export async function POST(request) {
  const { user, error } = await requirePermission(request, "profile:update-own");
  if (error) return error;
  const body = await request.json().catch(() => ({}));
  const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
  const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
  if (newPassword.length < 8) return jsonError("New password must have at least 8 characters.");
  const [rows] = await pool.execute("SELECT password_hash FROM users WHERE id = ?", [user.id]);
  if (!rows[0] || !(await bcrypt.compare(currentPassword, rows[0].password_hash))) return jsonError("Current password is incorrect.", 403);
  await pool.execute("UPDATE users SET password_hash = ? WHERE id = ?", [await bcrypt.hash(newPassword, 12), user.id]);
  return NextResponse.json({ ok: true });
}
