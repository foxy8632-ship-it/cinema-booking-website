import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { jsonError } from "@/lib/http";
import { holdIsIntact, lockBooking } from "@/lib/bookings";
import { evaluatePromo } from "@/lib/promo";
import { rateLimit } from "@/lib/rate-limit";

async function updatePromo(request, context, remove) {
  const { user, error } = await requirePermission(request, "promo:apply-own");
  if (error) return error;
  if (!rateLimit(`promo:${user.id}`, 20, 10 * 60_000)) return jsonError("Too many promo attempts. Please wait a few minutes.", 429);
  const { id } = await context.params;
  const body = remove ? {} : await request.json().catch(() => ({}));
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const booking = await lockBooking(connection, id);
    if (!booking || String(booking.user_id) !== String(user.id)) { await connection.rollback(); return jsonError("Booking not found.", 404); }
    if (!(await holdIsIntact(connection, booking))) { await connection.rollback(); return jsonError("This seat hold expired. Start a new booking.", 409); }
    const [[sum]] = await connection.execute("SELECT COALESCE(SUM(price_snapshot), 0) AS subtotal FROM booking_seats WHERE booking_id = ?", [id]);
    const subtotal = Number(sum.subtotal);
    let code = null, discount = 0;
    if (!remove) {
      const result = await evaluatePromo(connection, body.code, subtotal);
      if (result.error) { await connection.rollback(); return jsonError(result.error, 422); }
      code = result.promo.code; discount = result.discount;
    }
    await connection.execute("UPDATE bookings SET promo_code = ?, discount_amount = ?, total_amount = ? WHERE id = ?", [code, discount, subtotal - discount, id]);
    await writeAudit(connection, user.id, remove ? "promo.removed" : "promo.applied", "booking", id, { code, discount });
    await connection.commit();
    return NextResponse.json({ promo_code: code, discount_amount: discount, total_amount: subtotal - discount });
  } catch {
    await connection.rollback();
    return jsonError("Could not update the promo code.", 500);
  } finally { connection.release(); }
}

export const POST = (request, context) => updatePromo(request, context, false);
export const DELETE = (request, context) => updatePromo(request, context, true);
