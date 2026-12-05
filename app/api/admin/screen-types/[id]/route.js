import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { cleanText, jsonError } from "@/lib/http";
import { writeAudit } from "@/lib/audit";
import { ensureScreenTypeCatalog } from "@/lib/screen-type-catalog";

export async function PATCH(request, context) {
  const { user, error } = await requirePermission(request, "*");
  if (error) return error;
  await ensureScreenTypeCatalog();
  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const name = cleanText(body.name, 80);
  if (!name) return jsonError("Enter a screen type name.");

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [types] = await connection.execute("SELECT id, name FROM screen_types WHERE id = ? FOR UPDATE", [id]);
    if (!types[0]) {
      await connection.rollback();
      return jsonError("Screen type not found.", 404);
    }
    const [duplicates] = await connection.execute("SELECT id FROM screen_types WHERE LOWER(name) = LOWER(?) AND id <> ? LIMIT 1", [name, id]);
    if (duplicates.length) {
      await connection.rollback();
      return jsonError("A screen type with this name already exists.", 409);
    }
    await connection.execute("UPDATE screen_types SET name = ? WHERE id = ?", [name, id]);
    await writeAudit(connection, user.id, "screen_type.renamed", "screen_type", id, { oldName: types[0].name, name });
    await connection.commit();
    return NextResponse.json({ screenType: { id, name } });
  } catch (err) {
    await connection.rollback().catch(() => {});
    console.error("PATCH /api/admin/screen-types/[id] failed:", err);
    return jsonError(err.code === "ER_DUP_ENTRY" ? "A screen type with this name already exists." : "Could not rename the screen type.", err.code === "ER_DUP_ENTRY" ? 409 : 500);
  } finally {
    connection.release();
  }
}

export async function DELETE(request, context) {
  const { user, error } = await requirePermission(request, "*");
  if (error) return error;
  await ensureScreenTypeCatalog();
  const { id } = await context.params;
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [types] = await connection.execute("SELECT id, name FROM screen_types WHERE id = ? FOR UPDATE", [id]);
    if (!types[0]) {
      await connection.rollback();
      return jsonError("Screen type not found.", 404);
    }
    const [[usage]] = await connection.execute("SELECT COUNT(*) AS total FROM auditoriums WHERE screen_type = ?", [id]);
    if (Number(usage.total) > 0) {
      await connection.rollback();
      return jsonError(`Reassign the ${usage.total} screen(s) using “${types[0].name}” before deleting it.`, 409);
    }
    const [[catalogSize]] = await connection.execute("SELECT COUNT(*) AS total FROM screen_types");
    if (Number(catalogSize.total) <= 1) {
      await connection.rollback();
      return jsonError("Keep at least one screen type in the catalog.", 409);
    }
    await connection.execute("DELETE FROM screen_types WHERE id = ?", [id]);
    await writeAudit(connection, user.id, "screen_type.deleted", "screen_type", id, { name: types[0].name });
    await connection.commit();
    return NextResponse.json({ ok: true });
  } catch (err) {
    await connection.rollback().catch(() => {});
    console.error("DELETE /api/admin/screen-types/[id] failed:", err);
    return jsonError("Could not delete the screen type.", 500);
  } finally {
    connection.release();
  }
}

