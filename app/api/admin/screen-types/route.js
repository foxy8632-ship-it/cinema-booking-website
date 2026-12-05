import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { cleanText, jsonError } from "@/lib/http";
import { writeAudit } from "@/lib/audit";
import { ensureScreenTypeCatalog, screenTypeSlug } from "@/lib/screen-type-catalog";

export async function GET(request) {
  const { error } = await requirePermission(request, "*");
  if (error) return error;
  try {
    await ensureScreenTypeCatalog();
    const [screenTypes] = await pool.execute(`SELECT st.id, st.name, COUNT(a.id) AS usage_count
      FROM screen_types st LEFT JOIN auditoriums a ON a.screen_type = st.id
      GROUP BY st.id, st.name ORDER BY st.name, st.id`);
    return NextResponse.json({ screenTypes: screenTypes.map((type) => ({ ...type, usage_count: Number(type.usage_count) })) });
  } catch (error) {
    console.error("GET /api/admin/screen-types failed:", error);
    return jsonError("Could not load screen types.", 503);
  }
}

export async function POST(request) {
  const { user, error } = await requirePermission(request, "*");
  if (error) return error;
  await ensureScreenTypeCatalog();
  const body = await request.json().catch(() => ({}));
  const name = cleanText(body.name, 80);
  if (!name) return jsonError("Enter a screen type name.");

  try {
    const [existing] = await pool.execute("SELECT id FROM screen_types WHERE LOWER(name) = LOWER(?) LIMIT 1", [name]);
    if (existing.length) return jsonError("A screen type with this name already exists.", 409);
    const base = screenTypeSlug(name);
    let id = base;
    for (let suffix = 2; ; suffix++) {
      const [rows] = await pool.execute("SELECT id FROM screen_types WHERE id = ? LIMIT 1", [id]);
      if (!rows.length) break;
      const tail = `-${suffix}`;
      id = `${base.slice(0, 40 - tail.length).replace(/-+$/g, "")}${tail}`;
    }
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute("INSERT INTO screen_types (id, name) VALUES (?, ?)", [id, name]);
      await writeAudit(connection, user.id, "screen_type.created", "screen_type", id, { name });
      await connection.commit();
    } catch (err) {
      await connection.rollback().catch(() => {});
      throw err;
    } finally {
      connection.release();
    }
    return NextResponse.json({ screenType: { id, name, usage_count: 0 } }, { status: 201 });
  } catch (err) {
    console.error("POST /api/admin/screen-types failed:", err);
    return jsonError(err.code === "ER_DUP_ENTRY" ? "A screen type with this name already exists." : "Could not add the screen type.", err.code === "ER_DUP_ENTRY" ? 409 : 500);
  }
}

