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
  if (!["availability", "visibility", "edit_time", "cancel"].includes(body.action)) return jsonError("Choose a bulk showtime action.");
  if (body.action === "visibility" && typeof body.visible !== "boolean") return jsonError("Choose whether selected screenings should be visible to customers.");
  if (body.action === "edit_time" && (typeof body.newTime !== "string" || !/^\d{2}:\d{2}$/.test(body.newTime) || Number(body.newTime.slice(0, 2)) > 23 || Number(body.newTime.slice(3)) > 59)) return jsonError("Choose a valid showtime hour.");
  await ensureShowtimeAvailabilitySchema();

  let availability = null;
  if (body.action === "availability") {
    const item = body.availability && typeof body.availability === "object" ? body.availability : {};
    const mode = item.status;
    if (!["keep", "hidden", "announced", "booking_open", "booking_closed"].includes(mode)) return jsonError("Choose a valid showtime availability status.");
    const windowNames = ["announcementAt", "bookingOpensAt", "bookingClosesAt"];
    const windowFields = [...new Set(Array.isArray(item.windowFields) ? item.windowFields.filter((field) => windowNames.includes(field)) : [])];
    if (mode === "keep") {
      const updateToggles = item.updateToggles === true;
      if (!windowFields.length && !updateToggles) return jsonError("Choose at least one booking setting to update.");
      availability = {
        mode,
        updateToggles,
        windowFields,
        publicVisibility: Boolean(item.publicVisibility),
        manualBookingEnabled: Boolean(item.manualBookingEnabled),
        announcementAt: item.announcementAt || null,
        bookingOpensAt: item.bookingOpensAt || null,
        bookingClosesAt: item.bookingClosesAt || null,
      };
      if (windowFields.some((field) => !isValidAvailabilityDate(availability[field]))) return jsonError("Use valid announcement and booking date/time values.");
    } else {
      availability = {
        mode,
        publicVisibility: mode === "hidden" ? false : true,
        manualBookingEnabled: mode === "booking_closed" ? false : true,
        announcementAt: item.announcementAt || null,
        bookingOpensAt: item.bookingOpensAt || null,
        bookingClosesAt: item.bookingClosesAt || null,
      };
      if (![availability.announcementAt, availability.bookingOpensAt, availability.bookingClosesAt].every(isValidAvailabilityDate)) return jsonError("Use valid announcement and booking date/time values.");
    }
    if (mode === "announced" && !availability.bookingOpensAt) return jsonError("Set a booking opening date and time for announced showtimes.");
    if (mode === "announced" && new Date(`${availability.bookingOpensAt}:00+07:00`) <= new Date()) return jsonError("The booking opening time must be in the future for an announced showtime.");
    if (mode === "booking_open") { availability.announcementAt = null; availability.bookingOpensAt = null; availability.bookingClosesAt = null; }
    if (mode === "booking_closed") { availability.announcementAt = null; availability.bookingOpensAt = null; }
    if (availability.bookingOpensAt && availability.bookingClosesAt && availability.bookingClosesAt <= availability.bookingOpensAt) return jsonError("Booking close time must be later than booking open time.");
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const placeholders = ids.map(() => "?").join(",");
    const [shows] = await connection.execute(`SELECT id,start_at,end_at,status,auditorium_id,start_at > NOW() AS is_future,DATE_FORMAT(start_at,'%Y-%m-%d') AS show_date,TIMESTAMPDIFF(MINUTE,start_at,end_at) AS duration_minutes,public_visibility,manual_booking_enabled,announcement_at,booking_opens_at,booking_closes_at FROM showtimes WHERE id IN (${placeholders}) FOR UPDATE`, ids);
    if (shows.length !== ids.length) { await connection.rollback(); return jsonError("One or more selected showtimes no longer exist.", 404); }
    let updatedCount = 0;
    let cancelledCount = 0;
    let skippedCount = 0;
    if (body.action === "edit_time") {
      if (shows.some((show) => show.status !== "scheduled" || Number(show.duration_minutes) < 1)) { await connection.rollback(); return jsonError("Only scheduled showtimes with a valid duration can be moved.", 409); }
      if (shows.some((show) => Number(show.is_future) !== 1)) { await connection.rollback(); return jsonError("A screening that has already started cannot be moved.", 409); }
      const [bookings] = await connection.execute(`SELECT id,status FROM bookings WHERE showtime_id IN (${placeholders}) FOR UPDATE`, ids);
      if (bookings.some((booking) => booking.status === "checked_in")) { await connection.rollback(); return jsonError("A screening with checked-in tickets cannot be moved.", 409); }
      // All schedule writers lock the auditorium row before checking overlaps.
      // Keep the same sorted lock order as showtime creation to avoid races and
      // reduce deadlocks when one bulk edit spans multiple screens.
      const auditoriumIds = [...new Set(shows.map((show) => Number(show.auditorium_id)))].sort((a, b) => a - b);
      for (const auditoriumId of auditoriumIds) {
        const [lockedScreens] = await connection.execute("SELECT id FROM auditoriums WHERE id = ? FOR UPDATE", [auditoriumId]);
        if (!lockedScreens.length) { await connection.rollback(); return jsonError("A selected screen no longer exists.", 409); }
      }
      const proposals = shows.map((show) => {
        const targetMinute = Number(new Date(`${show.show_date}T${body.newTime}:00Z`)) / 60_000;
        return { ...show, targetStart: `${show.show_date} ${body.newTime}`, targetMinute, targetEndMinute: targetMinute + Number(show.duration_minutes) };
      });
      for (const proposal of proposals) {
        const [[future]] = await connection.execute("SELECT STR_TO_DATE(?, '%Y-%m-%d %H:%i') > NOW() AS is_future", [proposal.targetStart]);
        if (Number(future.is_future) !== 1) { await connection.rollback(); return jsonError("The new showtime must be in the future on every selected screening date.", 409); }
        const [conflicts] = await connection.execute(`SELECT id FROM showtimes WHERE auditorium_id=? AND status='scheduled' AND id NOT IN (${placeholders})
          AND start_at < DATE_ADD(STR_TO_DATE(?, '%Y-%m-%d %H:%i'), INTERVAL ? MINUTE)
          AND end_at > STR_TO_DATE(?, '%Y-%m-%d %H:%i') LIMIT 1 FOR UPDATE`, [proposal.auditorium_id, ...ids, proposal.targetStart, Number(proposal.duration_minutes), proposal.targetStart]);
        if (conflicts.length) { await connection.rollback(); return jsonError("The new showtime conflicts with another screening on the same screen.", 409); }
      }
      for (let index = 0; index < proposals.length; index += 1) {
        const proposal = proposals[index];
        const overlap = proposals.slice(index + 1).some((other) => String(other.auditorium_id) === String(proposal.auditorium_id) && proposal.targetMinute < other.targetEndMinute && other.targetMinute < proposal.targetEndMinute);
        if (overlap) { await connection.rollback(); return jsonError("The selected showtimes would overlap on the same screen.", 409); }
      }
      for (const proposal of proposals) {
        await connection.execute("UPDATE showtimes SET start_at=STR_TO_DATE(?, '%Y-%m-%d %H:%i'),end_at=DATE_ADD(STR_TO_DATE(?, '%Y-%m-%d %H:%i'),INTERVAL ? MINUTE) WHERE id=?", [proposal.targetStart, proposal.targetStart, Number(proposal.duration_minutes), proposal.id]);
        await writeAudit(connection, user.id, "showtime.time_bulk_updated", "showtime", proposal.id, { startAt: proposal.targetStart, selectedIds: ids.length });
        updatedCount += 1;
      }
      await connection.commit();
      return NextResponse.json({ updatedCount, cancelledCount, skippedCount });
    }
    for (const show of shows) {
      const [[future]] = await connection.execute("SELECT start_at > NOW() AS is_future FROM showtimes WHERE id=?", [show.id]);
      if (show.status !== "scheduled" || Number(future.is_future) !== 1) { skippedCount += 1; continue; }
      if (body.action === "availability") {
        if (availability.mode === "keep") {
          const columns = [];
          const values = [];
          if (availability.updateToggles) {
            columns.push("public_visibility=?", "manual_booking_enabled=?");
            values.push(availability.publicVisibility ? 1 : 0, availability.manualBookingEnabled ? 1 : 0);
          }
          for (const field of availability.windowFields) {
            const column = { announcementAt: "announcement_at", bookingOpensAt: "booking_opens_at", bookingClosesAt: "booking_closes_at" }[field];
            columns.push(`${column}=?`);
            values.push(sqlDateTime(availability[field]));
          }
          const nextOpens = availability.windowFields.includes("bookingOpensAt") ? sqlDateTime(availability.bookingOpensAt) : show.booking_opens_at;
          const nextCloses = availability.windowFields.includes("bookingClosesAt") ? sqlDateTime(availability.bookingClosesAt) : show.booking_closes_at;
          if (nextOpens && nextCloses && String(nextCloses) <= String(nextOpens)) { await connection.rollback(); return jsonError("Booking close time must be later than booking open time."); }
          await connection.execute(`UPDATE showtimes SET ${columns.join(",")} WHERE id=?`, [...values, show.id]);
        } else {
          await connection.execute(`UPDATE showtimes SET public_visibility=?,manual_booking_enabled=?,announcement_at=?,booking_opens_at=?,booking_closes_at=? WHERE id=?`, [availability.publicVisibility ? 1 : 0, availability.manualBookingEnabled ? 1 : 0, sqlDateTime(availability.announcementAt), sqlDateTime(availability.bookingOpensAt), sqlDateTime(availability.bookingClosesAt), show.id]);
        }
        await writeAudit(connection, user.id, "showtime.availability_bulk_updated", "showtime", show.id, { status: availability.status || body.availability.status, selectedIds: ids.length });
        updatedCount += 1;
        continue;
      }
      if (body.action === "visibility") {
        await connection.execute("UPDATE showtimes SET public_visibility=?,announcement_at=CASE WHEN ?=1 THEN NULL ELSE announcement_at END WHERE id=?", [body.visible ? 1 : 0, body.visible ? 1 : 0, show.id]);
        await writeAudit(connection, user.id, body.visible ? "showtime.shown_to_customers" : "showtime.hidden_from_customers", "showtime", show.id, { selectedIds: ids.length });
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

