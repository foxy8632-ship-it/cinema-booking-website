import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { cleanText, jsonError } from "@/lib/http";
import { normalizeSeatLayout } from "@/lib/seat-layouts";
import { ensureSeatLayoutSchema, parseStoredSeatLayout } from "@/lib/seat-layout-schema";
import { validateSeatLayout } from "@/lib/seat-layout-validation";

export async function PATCH(request, context) {
  const { user, error } = await requirePermission(request, "showtime:manage");
  if (error) return error;
  const { id } = await context.params;
  if (!/^\d+$/.test(String(id))) return jsonError("Preset not found.", 404);
  const body = await request.json().catch(() => ({}));
  await ensureSeatLayoutSchema();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute("SELECT id,name,layout_json FROM seat_layout_presets WHERE id=? FOR UPDATE", [id]);
    if (!rows[0]) { await connection.rollback(); return jsonError("Preset not found.", 404); }
    const current = rows[0];
    const name = Object.hasOwn(body, "name") ? cleanText(body.name, 80) : current.name;
    if (!name) { await connection.rollback(); return jsonError("Enter a preset name from 1 to 80 characters."); }
    if (Object.hasOwn(body, "name")) {
      const [duplicates] = await connection.execute("SELECT id FROM seat_layout_presets WHERE LOWER(name)=LOWER(?) AND id<>? LIMIT 1", [name, id]);
      if (duplicates.length) { await connection.rollback(); return jsonError("A preset with this name already exists.", 409); }
    }
    let layout = parseStoredSeatLayout(current.layout_json);
    if (Object.hasOwn(body, "layout")) {
      const validated = validateSeatLayout({ ...body.layout, presetName: name });
      if (validated.error) { await connection.rollback(); return jsonError(validated.error); }
      layout = normalizeSeatLayout(validated.layout);
    } else {
      layout = normalizeSeatLayout({ ...layout, presetName: name });
    }
    await connection.execute("UPDATE seat_layout_presets SET name=?,layout_json=?,updated_by_user_id=? WHERE id=?", [name, JSON.stringify(layout), user.id, id]);
    await writeAudit(connection, user.id, "seat_layout_preset.updated", "seat_layout_preset", id, { name, contentChanged: Object.hasOwn(body, "layout"), renamed: name !== current.name });
    await connection.commit();
    return NextResponse.json({ preset: { id: String(id), name, layout } });
  } catch (cause) {
    await connection.rollback().catch(() => {});
    console.error("PATCH /api/admin/seat-layout-presets failed:", cause);
    return jsonError(cause.code === "ER_DUP_ENTRY" ? "A preset with this name already exists." : "Could not update the seat layout preset.", cause.code === "ER_DUP_ENTRY" ? 409 : 500);
  } finally {
    connection.release();
  }
}

export async function DELETE(request, context) {
  const { user, error } = await requirePermission(request, "showtime:manage");
  if (error) return error;
  const { id } = await context.params;
  if (!/^\d+$/.test(String(id))) return jsonError("Preset not found.", 404);
  await ensureSeatLayoutSchema();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute("SELECT name FROM seat_layout_presets WHERE id=? FOR UPDATE", [id]);
    if (!rows[0]) { await connection.rollback(); return jsonError("Preset not found.", 404); }
    await connection.execute("DELETE FROM seat_layout_presets WHERE id=?", [id]);
    await writeAudit(connection, user.id, "seat_layout_preset.deleted", "seat_layout_preset", id, { name: rows[0].name });
    await connection.commit();
    return NextResponse.json({ ok: true, id: String(id) });
  } catch (cause) {
    await connection.rollback().catch(() => {});
    console.error("DELETE /api/admin/seat-layout-presets failed:", cause);
    return jsonError("Could not delete the seat layout preset.", 500);
  } finally {
    connection.release();
  }
}

