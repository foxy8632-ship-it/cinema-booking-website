import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { pool } from "@/lib/db";
import { jsonError } from "@/lib/http";

export async function PATCH(request, context) {
  const { user: actor, error } = await requirePermission(request, "*");
  if (error) return error;
  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const role = ["admin", "customer", "cinema_staff"].includes(body.role) ? body.role : null;
  const status = ["active", "disabled"].includes(body.status) ? body.status : null;
  const cinemaId = body.assignedCinemaId ? Number(body.assignedCinemaId) : null;
  if (!role || !status) return jsonError("Role and account status are required.");
  if (String(actor.id) === String(id) && (role !== "admin" || status !== "active")) return jsonError("You cannot remove or disable your own Admin access.", 403);
  if (role === "cinema_staff" && !Number.isSafeInteger(cinemaId)) return jsonError("Assign Cinema Staff to an active cinema.");
  if (role !== "cinema_staff" && cinemaId) return jsonError("Only Cinema Staff accounts can have an assigned cinema.");
  if (role === "cinema_staff") {
    const [cinemas] = await pool.execute("SELECT id FROM cinemas WHERE id = ? AND status = 'active'", [cinemaId]);
    if (!cinemas[0]) return jsonError("The selected cinema is unavailable.");
  }
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [targetRows] = await connection.execute("SELECT id, role, status FROM users WHERE id = ? FOR UPDATE", [id]);
    const target = targetRows[0];
    if (!target) { await connection.rollback(); return jsonError("User not found.", 404); }
    if (target.role === "admin" && target.status === "active" && (role !== "admin" || status !== "active")) {
      const [[count]] = await connection.execute("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND status = 'active'");
      if (Number(count.n) <= 1) { await connection.rollback(); return jsonError("Keep at least one active Admin account.", 409); }
    }
    await connection.execute("UPDATE users SET role = ?, status = ?, assigned_cinema_id = ? WHERE id = ?", [role, status, role === "cinema_staff" ? cinemaId : null, id]);
    await connection.execute("INSERT INTO audit_logs (actor_user_id, action, resource_type, resource_id, details_json) VALUES (?, 'user.access_updated', 'user', ?, ?)", [actor.id, String(id), JSON.stringify({ role, status, cinemaId })]);
    await connection.commit();
    return NextResponse.json({ ok: true });
  } catch { await connection.rollback(); return jsonError("Could not update user access.", 500); }
  finally { connection.release(); }
}

export async function DELETE(request, context) {
  const { user: actor, error } = await requirePermission(request, "*");
  if (error) return error;
  const { id } = await context.params;
  if (String(actor.id) === String(id)) return jsonError("You cannot permanently delete your own Admin account.", 403);

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();

    // Lock active Admin rows first so simultaneous deletes cannot remove the final one.
    const [activeAdmins] = await connection.execute(
      "SELECT id FROM users WHERE role = 'admin' AND status = 'active' ORDER BY id FOR UPDATE",
    );

    const [targetRows] = await connection.execute(
      "SELECT id, role, status FROM users WHERE id = ? FOR UPDATE",
      [id],
    );
    const target = targetRows[0];
    if (!target) {
      await connection.rollback();
      return jsonError("User not found.", 404);
    }

    if (target.role === "admin" && target.status === "active") {
      if (activeAdmins.length <= 1) {
        await connection.rollback();
        return jsonError("Keep at least one active Admin account.", 409);
      }
    }

    const [[bookingCount]] = await connection.execute(
      "SELECT COUNT(*) AS n FROM bookings WHERE user_id = ?",
      [id],
    );
    const [[paymentCount]] = await connection.execute(
      "SELECT COUNT(*) AS n FROM payments p JOIN bookings b ON b.id = p.booking_id WHERE b.user_id = ?",
      [id],
    );
    const [[reviewCount]] = await connection.execute(
      `SELECT COUNT(*) AS n FROM reviews r
       LEFT JOIN bookings b ON b.id = r.booking_id
       WHERE r.user_id = ? OR b.user_id = ?`,
      [id, id],
    );
    const deleted = {
      bookings: Number(bookingCount.n),
      payments: Number(paymentCount.n),
      reviews: Number(reviewCount.n),
    };

    // Free future seats tied to this user's bookings before removing ticket rows.
    await connection.execute(
      `UPDATE showtime_seats ss
       JOIN booking_seats bs ON bs.seat_id = ss.id
       JOIN bookings b ON b.id = bs.booking_id
       SET ss.status = 'available', ss.hold_booking_id = NULL, ss.hold_expires_at = NULL
       WHERE b.user_id = ?
         AND ((b.status = 'pending' AND ss.status = 'held' AND ss.hold_booking_id = b.id)
           OR (b.status IN ('paid', 'checked_in') AND ss.status = 'booked'))`,
      [id],
    );
    await connection.execute(
      `UPDATE showtime_seats ss
       JOIN bookings b ON b.id = ss.hold_booking_id
       SET ss.status = 'available', ss.hold_booking_id = NULL, ss.hold_expires_at = NULL
       WHERE b.user_id = ? AND ss.status = 'held'`,
      [id],
    );

    // Remove dependent history in FK-safe order. Refund decisions cascade with payments.
    await connection.execute(
      `DELETE r FROM reviews r
       LEFT JOIN bookings b ON b.id = r.booking_id
       WHERE r.user_id = ? OR b.user_id = ?`,
      [id, id],
    );
    await connection.execute(
      "DELETE p FROM payments p JOIN bookings b ON b.id = p.booking_id WHERE b.user_id = ?",
      [id],
    );
    await connection.execute(
      "DELETE bs FROM booking_seats bs JOIN bookings b ON b.id = bs.booking_id WHERE b.user_id = ?",
      [id],
    );
    await connection.execute("DELETE FROM bookings WHERE user_id = ?", [id]);

    await connection.execute(
      `INSERT INTO audit_logs (actor_user_id, action, resource_type, resource_id, details_json)
       VALUES (?, 'user.permanently_deleted', 'user', ?, ?)`,
      [actor.id, String(id), JSON.stringify({
        role: target.role,
        ...deleted,
      })],
    );
    await connection.execute("DELETE FROM users WHERE id = ?", [id]);
    await connection.commit();

    return NextResponse.json({ ok: true, deleted });
  } catch (err) {
    if (connection) await connection.rollback().catch(() => {});
    console.error("DELETE /api/admin/users failed:", err);
    return jsonError("Could not permanently delete this user.", 409);
  } finally { connection?.release(); }
}
