import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { pool } from "@/lib/db";
import { cleanText, jsonError } from "@/lib/http";
import { inferScreenType } from "@/lib/screen-presets";
import { ensureScreenTypeCatalog } from "@/lib/screen-type-catalog";

export async function PATCH(request, context) {
  const { user, error } = await requirePermission(request, "*");
  if (error) return error;
  await ensureScreenTypeCatalog();
  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const name = cleanText(body.name, 120);
  const city = cleanText(body.city, 100);
  const address = cleanText(body.address, 255);
  const photoUrl = cleanText(body.photo_url, 500);
  const status = ["active", "inactive"].includes(body.status) ? body.status : null;
  if (!name || !city || !status) return jsonError("Cinema name, city and status are required.");
  if (Object.hasOwn(body, "auditoriums") && !Array.isArray(body.auditoriums)) return jsonError("Send the screen list as an array.");

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [existingCinema] = await connection.execute("SELECT id FROM cinemas WHERE id = ? FOR UPDATE", [id]);
    if (!existingCinema[0]) {
      await connection.rollback();
      return jsonError("Cinema not found.", 404);
    }

    if (status === "inactive") {
      const [[shows]] = await connection.execute("SELECT COUNT(*) AS n FROM showtimes WHERE cinema_id = ? AND status = 'scheduled' AND end_at > NOW()", [id]);
      if (Number(shows.n) > 0) {
        await connection.rollback();
        return jsonError("Cancel upcoming showtimes before deactivating this cinema.", 409);
      }
    }

    let screenSummary;
    if (Array.isArray(body.auditoriums)) {
      if (body.auditoriums.length > 100) throw Object.assign(new Error("A cinema can have at most 100 screens."), { status: 400 });
      const [typeRows] = await connection.execute("SELECT id FROM screen_types FOR UPDATE");
      const typeIds = new Set(typeRows.map((type) => type.id));
      const [existingScreens] = await connection.execute("SELECT id, name, screen_type, status FROM auditoriums WHERE cinema_id = ? ORDER BY id FOR UPDATE", [id]);
      const existingById = new Map(existingScreens.map((screen) => [String(screen.id), screen]));
      const submitted = body.auditoriums.map((screen) => {
        const rawId = screen?.id;
        const screenId = rawId === null || rawId === undefined || rawId === "" ? null : Number(rawId);
        const screenName = cleanText(screen?.name, 100);
        const requestedType = cleanText(screen?.screen_type, 40) || inferScreenType(screenName);
        const screenType = typeIds.has(requestedType) ? requestedType : null;
        const screenStatus = ["active", "inactive"].includes(screen?.status) ? screen.status : null;
        if ((screenId !== null && (!Number.isSafeInteger(screenId) || screenId < 1)) || !screenStatus || !screenType) {
          throw Object.assign(new Error("One of the screen entries is invalid or uses an unknown screen type."), { status: 400 });
        }
        if (screenId === null && screenStatus !== "active") {
          throw Object.assign(new Error("New screens must be active."), { status: 400 });
        }
        if ((screenStatus === "active" || screenId === null) && !screenName) {
          throw Object.assign(new Error("Every active screen needs a name."), { status: 400 });
        }
        return { id: screenId, name: screenName, screenType, status: screenStatus, remove: screen?.remove === true };
      });
      const submittedIds = submitted.filter((screen) => screen.id !== null).map((screen) => String(screen.id));
      if (new Set(submittedIds).size !== submittedIds.length || submitted.some((screen) => screen.id !== null && !existingById.has(String(screen.id)))) {
        throw Object.assign(new Error("The screen list changed. Reload the cinema and try again."), { status: 409 });
      }

      const submittedById = new Map(submitted.filter((screen) => screen.id !== null).map((screen) => [String(screen.id), screen]));
      const usageById = new Map();
      if (existingScreens.length) {
        const ids = existingScreens.map((screen) => screen.id);
        const placeholders = ids.map(() => "?").join(",");
        const [usageRows] = await connection.execute(`SELECT auditorium_id, COUNT(*) AS total, SUM(CASE WHEN status = 'scheduled' AND end_at > NOW() THEN 1 ELSE 0 END) AS upcoming FROM showtimes WHERE auditorium_id IN (${placeholders}) GROUP BY auditorium_id`, ids);
        for (const row of usageRows) usageById.set(String(row.auditorium_id), { total: Number(row.total), upcoming: Number(row.upcoming || 0) });
      }

      const screenPlan = existingScreens.map((screen) => {
        const requested = submittedById.get(String(screen.id));
        const desiredStatus = requested?.status || "inactive";
        const removeRequested = requested?.remove === true || !requested || (screen.status === "active" && desiredStatus === "inactive");
        const usage = usageById.get(String(screen.id)) || { total: 0, upcoming: 0 };
        if (desiredStatus === "inactive" && removeRequested && usage.upcoming > 0) {
          throw Object.assign(new Error(`Cancel upcoming showtimes on “${screen.name}” before removing it.`), { status: 409 });
        }
        if (desiredStatus === "inactive" && removeRequested && usage.total === 0) return { ...screen, action: "delete" };
        if (desiredStatus === "inactive") return { ...screen, name: requested?.name || screen.name, screen_type: requested?.screenType || screen.screen_type, status: "inactive", action: "keep" };
        return { ...screen, name: requested.name, screen_type: requested.screenType, status: "active", action: "keep" };
      });
      const newScreens = submitted.filter((screen) => screen.id === null);
      const activeScreenCount = screenPlan.filter((screen) => screen.action === "keep" && screen.status === "active").length + newScreens.length;
      const finalNames = [
        ...screenPlan.filter((screen) => screen.action === "keep").map((screen) => screen.name),
        ...newScreens.map((screen) => screen.name),
      ];
      if (!activeScreenCount || new Set(finalNames.map((screenName) => screenName.toLocaleLowerCase())).size !== finalNames.length) {
        throw Object.assign(new Error("Keep at least one screen and use a unique name for each screen."), { status: 400 });
      }

      const temporaryPrefix = `_screen_edit_${randomUUID().replaceAll("-", "")}_`;
      for (const screen of existingScreens) {
        await connection.execute("UPDATE auditoriums SET name = ? WHERE id = ? AND cinema_id = ?", [`${temporaryPrefix}${screen.id}`, screen.id, id]);
      }
      for (const screen of screenPlan) {
        if (screen.action === "delete") {
          await connection.execute("DELETE FROM auditoriums WHERE id = ? AND cinema_id = ?", [screen.id, id]);
        } else {
          await connection.execute("UPDATE auditoriums SET name = ?, screen_type = ?, status = ? WHERE id = ? AND cinema_id = ?", [screen.name, screen.screen_type || screen.screenType || "custom", screen.status, screen.id, id]);
        }
      }
      for (const screen of newScreens) {
        await connection.execute("INSERT INTO auditoriums (cinema_id, name, screen_type, status) VALUES (?, ?, ?, 'active')", [id, screen.name, screen.screenType]);
      }
      screenSummary = screenPlan.map(({ name: screenName, status: screenStatus, action }) => ({ name: screenName, status: action === "delete" ? "removed" : screenStatus }));
      screenSummary.push(...newScreens.map((screen) => ({ name: screen.name, status: "active" })));
    }

    await connection.execute("UPDATE cinemas SET name = ?, city = ?, address = ?, photo_url = ?, status = ? WHERE id = ?", [name, city, address, photoUrl || null, status, id]);
    const auditDetails = { name, city, status, ...(screenSummary ? { auditoriums: screenSummary } : {}) };
    await connection.execute("INSERT INTO audit_logs (actor_user_id, action, resource_type, resource_id, details_json) VALUES (?, 'cinema.updated', 'cinema', ?, ?)", [user.id, String(id), JSON.stringify(auditDetails)]);
    await connection.commit();
    return NextResponse.json({ ok: true });
  } catch (err) {
    await connection.rollback().catch(() => {});
    if (err.status) return jsonError(err.message, err.status);
    return jsonError(err.code === "ER_DUP_ENTRY" ? "A screen with this name already exists at the cinema." : "Could not update cinema.", err.code === "ER_DUP_ENTRY" ? 409 : 500);
  } finally { connection.release(); }
}

