import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { cleanText, jsonError } from "@/lib/http";
import { normalizeSeatLayout } from "@/lib/seat-layouts";
import { ensureImaxLayoutPreset, ensureSeatLayoutSchema, parseStoredSeatLayout } from "@/lib/seat-layout-schema";
import { validateSeatLayout } from "@/lib/seat-layout-validation";

export async function GET(request) {
  const { error } = await requirePermission(request, "showtime:manage");
  if (error) return error;
  try {
    await ensureSeatLayoutSchema();
    await ensureImaxLayoutPreset();
    const [rows] = await pool.execute("SELECT id,name,layout_json,created_at,updated_at FROM seat_layout_presets ORDER BY name,id");
    return NextResponse.json({ presets: rows.map((row) => ({ id: String(row.id), name: row.name, layout: normalizeSeatLayout(parseStoredSeatLayout(row.layout_json)), created_at: row.created_at, updated_at: row.updated_at })) });
  } catch (cause) {
    console.error("GET /api/admin/seat-layout-presets failed:", cause);
    return jsonError("Could not load seat layout presets.", 503);
  }
}

export async function POST(request) {
  const { user, error } = await requirePermission(request, "showtime:manage");
  if (error) return error;
  const body = await request.json().catch(() => ({}));
  const name = cleanText(body.name, 80);
  if (!name) return jsonError("Enter a preset name from 1 to 80 characters.");
  const validated = validateSeatLayout({ ...body.layout, presetName: name });
  if (validated.error) return jsonError(validated.error);
  const layout = normalizeSeatLayout(validated.layout);
  try {
    await ensureSeatLayoutSchema();
    const [existing] = await pool.execute("SELECT id FROM seat_layout_presets WHERE LOWER(name)=LOWER(?) LIMIT 1", [name]);
    if (existing.length) return jsonError("A preset with this name already exists. Choose it to apply or edit, or use another name.", 409);
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [result] = await connection.execute("INSERT INTO seat_layout_presets (name,layout_json,created_by_user_id,updated_by_user_id) VALUES (?,?,?,?)", [name, JSON.stringify(layout), user.id, user.id]);
      await writeAudit(connection, user.id, "seat_layout_preset.created", "seat_layout_preset", result.insertId, { name, rows: layout.rows.length, seats: layout.rows.reduce((sum, row) => sum + row.seats.length, 0), categories: layout.categories.length });
      await connection.commit();
      return NextResponse.json({ preset: { id: String(result.insertId), name, layout } }, { status: 201 });
    } catch (cause) {
      await connection.rollback().catch(() => {});
      if (cause.code === "ER_DUP_ENTRY") return jsonError("A preset with this name already exists.", 409);
      throw cause;
    } finally {
      connection.release();
    }
  } catch (cause) {
    console.error("POST /api/admin/seat-layout-presets failed:", cause);
    return jsonError("Could not save the seat layout preset.", 500);
  }
}

