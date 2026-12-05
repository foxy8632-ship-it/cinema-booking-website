import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { jsonError } from "@/lib/http";
import { ensureShowtimeAvailabilitySchema, isValidAvailabilityDate, sqlDateTime } from "@/lib/showtime-availability";

export async function POST(request) {
  const { user, error } = await requirePermission(request, "showtime:manage");
  if (error) return error;
  const body = await request.json().catch(() => ({}));
  const ids = [...new Set(Array.isArray(body.showtimeIds) ? body.showtimeIds.map(Number) : [])];
  if (!ids.length || ids.length > 500 || ids.some((id) => !Number.isSafeInteger(id) || id < 1)) return jsonError("Select between 1 and 500 valid showtimes.");
  if (!["availability", "cancel"].includes(body.action)) return jsonError("Choose a bulk showtime action.");
  await ensureShowtimeAvailabilitySchema();

  let availability = null;
  if (body.action === "availability") {
    const item = body.availability && typeof body.availability === "object" ? body.availability : {};
    const mode = item.status;
    if (!["keep", "hidden", "announced", "booking_open", "booking_closed"].includes(mode)) return jsonError("Choose a valid showtime availability status.");
    availability = {
      publicVisibility: mode === "hidden" ? false : mode === "keep" ? Boolean(item.publicVisibility) : true,
      manualBookingEnabled: mode === "booking_closed" ? false : mode === "keep" ? Boolean(item.manualBookingEnabled) : true,
      announcementAt: item.announcementAt || null,
      bookingOpensAt: item.bookingOpensAt || null,
      bookingClosesAt: item.bookingClosesAt || null,
    };
    if (![availability.announcementAt, availability.bookingOpensAt, availability.bookingClosesAt].every(isValidAvailabilityDate)) return jsonError("Use valid announcement and booking date/time values.");
    if (mode === "announced" && !availability.bookingOpensAt) return jsonError("Set a booking opening date and time for announced showtimes.");
    if (mode === "announced" && new Date(availability.bookingOpensAt) <= new Date()) return jsonError("The booking opening time must be in the future for an announced showtime.");
    if (mode === "booking_open") { availability.announcementAt = null; availability.bookingOpensAt = null; availability.bookingClosesAt = null; }
    if (mode === "booking_closed") { availability.announcementAt = null; availability.bookingOpensAt = null; }
    if (availability.bookingOpensAt && availability.bookingClosesAt && availability.bookingClosesAt <= availability.bookingOpensAt) return jsonError("Booking close time must be later than booking open time.");
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const placeholders = ids.map(() => "?").join(",");
    const [shows] = await connection.execute(`SELECT id,start_at,status FROM showtimes WHERE id IN (${placeholders}) FOR UPDATE`, ids);
    if (shows.length !== ids.length) { await connection.rollback(); return jsonError("One or more selected showtimes no longer exist.", 404); }
    let updatedCount = 0;
    let cancelledCount = 0;
    let skippedCount = 0;
    for (const show of shows) {
      if (show.status !== "scheduled" || new Date(String(show.start_at).replace(" ", "T")) <= new Date()) { skippedCount += 1; continue; }
      if (body.action === "availability") {
        await connection.execute(`UPDATE showtimes SET public_visibility=?,manual_booking_enabled=?,announcement_at=?,booking_opens_at=?,booking_closes_at=? WHERE id=?`, [availability.publicVisibility ? 1 : 0, availability.manualBookingEnabled ? 1 : 0, sqlDateTime(availability.announcementAt), sqlDateTime(availability.bookingOpensAt), sqlDateTime(availability.bookingClosesAt), show.id]);
        await writeAudit(connection, user.id, "showtime.availability_bulk_updated", "showtime", show.id, { status: availability.status || body.availability.status, selectedIds: ids.length });
        updatedCount += 1;
        continue;
      }
      const [[checkedIn]] = await connection.execute("SELECT COUNT(*) AS n FROM bookings WHERE showtime_id=? AND status='checked_in'", [show.id]);
      if (Number(checkedIn.n) > 0) { skippedCount += 1; continue; }
      const [bookings] = await connection.execute("SELECT id FROM bookings WHERE showtime_id=? AND status IN ('pending','paid') FOR UPDATE", [show.id]);
      for (const booking of bookings) {
        await connection.execute("UPDATE bookings SET status='cancelled',cancel_reason='Showtime cancelled by administrator' WHERE id=?", [booking.id]);
        await connection.execute("UPDATE payments SET status='refund_pending' WHERE booking_id=? AND status='paid'", [booking.id]);
        await connection.execute("UPDATE payments SET status='failed' WHERE booking_id=? AND status IN ('pending','verifying')", [booking.id]);
      }
      await connection.execute("UPDATE showtime_seats SET status='available',hold_booking_id=NULL,hold_expires_at=NULL WHERE showtime_id=?", [show.id]);
      await connection.execute("UPDATE showtimes SET status='cancelled' WHERE id=?", [show.id]);
      await writeAudit(connection, user.id, "showtime.cancelled", "showtime", show.id, { reason: "Bulk cancellation from hierarchical showtime selection" });
      cancelledCount += 1;
    }
    await connection.commit();
    return NextResponse.json({ updatedCount, cancelledCount, skippedCount });
  } catch (cause) {
    await connection.rollback();
    console.error("POST /api/admin/showtimes/bulk failed:", cause);
    return jsonError("Could not update the selected showtimes.", 500);
  } finally {
    connection.release();
  }
}

