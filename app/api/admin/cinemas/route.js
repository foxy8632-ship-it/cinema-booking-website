import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { cleanText, jsonError } from "@/lib/http";
import { getScreenPreset, inferScreenType } from "@/lib/screen-presets";

export async function GET(request) {
  try {
    const { error } = await requirePermission(request, "*");
    if (error) return error;
    const [cinemas] = await pool.execute("SELECT * FROM cinemas ORDER BY display_order, city, name, id");
    for (const cinema of cinemas) {
      const [auditoriums] = await pool.execute("SELECT id, name, screen_type, status FROM auditoriums WHERE cinema_id = ? ORDER BY id", [cinema.id]);
      cinema.auditoriums = auditoriums;
    }
    return NextResponse.json({ cinemas });
  } catch (error) {
    console.error("GET /api/admin/cinemas failed:", error);
    return jsonError("Could not load cinemas. Check the Next.js terminal and database connection.", 503);
  }
}

export async function POST(request) {
  let connection;
  try {
    const { user, error } = await requirePermission(request, "*");
    if (error) return error;
    const b = await request.json().catch(() => ({}));
    const name = cleanText(b.name, 120), city = cleanText(b.city, 100), address = cleanText(b.address, 255), photoUrl = cleanText(b.photo_url, 500);
    const screens = Array.isArray(b.auditoriums)
      ? b.auditoriums.map((screen) => {
        const screenName = cleanText(screen?.name, 100);
        return { name: screenName, screenType: getScreenPreset(screen?.screen_type, screenName).id || inferScreenType(screenName) };
      })
      : [{ name: cleanText(b.auditorium, 100), screenType: inferScreenType(b.auditorium) }];
    const screenKeys = screens.map((screen) => screen.name.toLocaleLowerCase());
    if (!name || !city || !screens.length || screens.length > 100 || screens.some((screen) => !screen.name) || new Set(screenKeys).size !== screens.length) {
      return jsonError("Cinema name, city and at least one uniquely named screen are required.");
    }
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [[lastOrder]] = await connection.execute("SELECT display_order FROM cinemas ORDER BY display_order DESC, id DESC LIMIT 1 FOR UPDATE");
    const displayOrder = Number(lastOrder?.display_order || 0) + 1;
    const [inserted] = await connection.execute("INSERT INTO cinemas (name, city, address, photo_url, display_order) VALUES (?, ?, ?, ?, ?)", [name, city, address, photoUrl || null, displayOrder]);
    for (const screen of screens) await connection.execute("INSERT INTO auditoriums (cinema_id, name, screen_type) VALUES (?, ?, ?)", [inserted.insertId, screen.name, screen.screenType]);
    await connection.execute("INSERT INTO audit_logs (actor_user_id, action, resource_type, resource_id, details_json) VALUES (?, 'cinema.created', 'cinema', ?, ?)", [user.id, String(inserted.insertId), JSON.stringify({ screens })]);
    await connection.commit();
    return NextResponse.json({ id: inserted.insertId }, { status: 201 });
  } catch (err) {
    if (connection) await connection.rollback().catch(() => {});
    console.error("POST /api/admin/cinemas failed:", err);
    return jsonError(err.code === "ER_DUP_ENTRY" ? "A cinema with this name and city already exists." : "Could not save cinema. Check the Next.js terminal and database connection.", err.code === "ER_DUP_ENTRY" ? 409 : 503);
  } finally { connection?.release(); }
}
