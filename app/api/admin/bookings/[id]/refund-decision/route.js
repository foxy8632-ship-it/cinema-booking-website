import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { pool } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { cleanText, jsonError } from "@/lib/http";

export async function POST(request, context) {
  const { user, error } = await requirePermission(request, "refund:decide");
  if (error) return error;
  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const decision = ["approved", "declined"].includes(body.decision) ? body.decision : null;
  const note = cleanText(body.note, 500);
  if (!decision) return jsonError("Choose whether to approve or decline this refund.");
  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [rows] = await connection.execute(`SELECT b.id, b.reference, p.id AS payment_id, p.status AS payment_status
      FROM bookings b JOIN payments p ON p.booking_id = b.id WHERE b.id = ? FOR UPDATE`, [id]);
    const booking = rows[0];
    if (!booking) { await connection.rollback(); return jsonError("Booking payment not found.", 404); }
    if (booking.payment_status !== "refund_pending") {
      await connection.rollback();
      return jsonError("Admin decisions are available only for payments marked refund_pending.", 409);
    }
    await connection.execute(`INSERT INTO refund_decisions (payment_id, decision, decided_by_user_id, note)
      VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE decision = VALUES(decision), decided_by_user_id = VALUES(decided_by_user_id), note = VALUES(note), decided_at = CURRENT_TIMESTAMP`,
    [booking.payment_id, decision, user.id, note || null]);
    await writeAudit(connection, user.id, `refund.${decision}`, "booking", booking.id, { reference: booking.reference, paymentId: booking.payment_id, note });
    await connection.commit();
    return NextResponse.json({ ok: true, decision });
  } catch (err) {
    if (connection) await connection.rollback().catch(() => {});
    console.error("POST /api/admin/bookings refund decision failed:", err);
    return jsonError("Could not record the refund decision. Ensure database/migrations/001_refund_decisions.sql has been applied.", 503);
  } finally { connection?.release(); }
}
