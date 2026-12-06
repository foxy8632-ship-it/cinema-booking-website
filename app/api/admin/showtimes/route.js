import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { jsonError } from "@/lib/http";
import { writeAudit } from "@/lib/audit";
import { createDefaultSeatLayout, makeShowtimeSeats, normalizeSeatLayout } from "@/lib/seat-layouts";
import { ensureSeatLayoutSchema, parseStoredSeatLayout } from "@/lib/seat-layout-schema";
import { ensureScreenTypeCatalog } from "@/lib/screen-type-catalog";
import { availabilityStatusSql, ensureShowtimeAvailabilitySchema, isValidAvailabilityDate, sqlDateTime } from "@/lib/showtime-availability";

function parseAvailability(value) {
  const item = value && typeof value === "object" ? value : {};
  const normalized = {
    publicVisibility: item.publicVisibility !== false,
    manualBookingEnabled: item.manualBookingEnabled !== false,
    announcementAt: item.announcementAt || null,
    bookingOpensAt: item.bookingOpensAt || null,
    bookingClosesAt: item.bookingClosesAt || null,
  };
  if (![normalized.announcementAt, normalized.bookingOpensAt, normalized.bookingClosesAt].every(isValidAvailabilityDate)) return { error: "Use valid announcement and booking date/time values." };
  if (normalized.bookingOpensAt && normalized.bookingClosesAt && normalized.bookingClosesAt <= normalized.bookingOpensAt) return { error: "Booking close time must be later than booking open time." };
  return { availability: normalized };
}

export async function GET(request) {
  const { error } = await requirePermission(request, "showtime:manage");
  if (error) return error;
  await ensureScreenTypeCatalog();
  await ensureSeatLayoutSchema();
  await ensureShowtimeAvailabilitySchema();
  const [[movies], [cinemaRows], [showtimes], [seatLayouts]] = await Promise.all([
    pool.execute("SELECT id, title, runtime_minutes FROM movies WHERE status = 'published' ORDER BY title"),
    pool.execute(`SELECT c.id, c.name, c.city, a.id AS auditorium_id, a.name AS auditorium_name, a.screen_type, st.name AS screen_type_name FROM cinemas c
      JOIN auditoriums a ON a.cinema_id = c.id LEFT JOIN screen_types st ON st.id = a.screen_type
      WHERE c.status = 'active' AND a.status = 'active' ORDER BY c.display_order, c.name, a.name`),
    pool.execute(`SELECT s.id, s.movie_id, s.cinema_id, s.auditorium_id, s.start_at, s.status, s.public_visibility, s.manual_booking_enabled, s.announcement_at, s.booking_opens_at, s.booking_closes_at, (${availabilityStatusSql()}) AS availability_status, m.title AS movie_title, c.name AS cinema_name, a.name AS auditorium_name,
      (SELECT COUNT(*) FROM showtime_seats ss WHERE ss.showtime_id = s.id AND ss.layout_active=1) AS seat_count,
      (SELECT COUNT(*) FROM bookings b WHERE b.showtime_id = s.id AND b.status IN ('pending','paid','checked_in')) AS reservation_count
      FROM showtimes s JOIN movies m ON m.id = s.movie_id JOIN cinemas c ON c.id = s.cinema_id JOIN auditoriums a ON a.id = s.auditorium_id
      WHERE s.status = 'scheduled'
      ORDER BY s.start_at DESC`),
    pool.execute("SELECT auditorium_id, layout_json FROM auditorium_seat_layouts"),
  ]);
  const layoutByAuditorium = new Map(seatLayouts.map((row) => [String(row.auditorium_id), parseStoredSeatLayout(row.layout_json)]));
  const cinemaMap = new Map();
  for (const row of cinemaRows) {
    if (!cinemaMap.has(row.id)) cinemaMap.set(row.id, { id: row.id, name: row.name, city: row.city, auditoriums: [] });
    const layout = layoutByAuditorium.get(String(row.auditorium_id)) || createDefaultSeatLayout(row.screen_type, row.auditorium_name);
    cinemaMap.get(row.id).auditoriums.push({ auditorium_id: row.auditorium_id, auditorium_name: row.auditorium_name, screen_type: row.screen_type, screen_type_name: row.screen_type_name, categories: layout.categories });
  }
  const cinemas = [...cinemaMap.values()];
  return NextResponse.json({ movies, cinemas, showtimes });
}

export async function POST(request) {
  const { user, error } = await requirePermission(request, "showtime:manage");
  if (error) return error;
  await ensureSeatLayoutSchema();
  await ensureShowtimeAvailabilitySchema();
  const b = await request.json().catch(() => ({}));
  const movieId = Number(b.movieId);
  if (!Number.isSafeInteger(movieId) || movieId < 1 || !Array.isArray(b.schedules) || !b.schedules.length) return jsonError("Choose a movie and at least one cinema/screen.");
  const schedules = [];
  for (const schedule of b.schedules) {
    const cinemaId = Number(schedule?.cinemaId), auditoriumId = Number(schedule?.auditoriumId);
    const startAts = [...new Set(Array.isArray(schedule?.startAts) ? schedule.startAts.map((value) => String(value || "")) : [])];
    if (!Number.isSafeInteger(cinemaId) || cinemaId < 1 || !Number.isSafeInteger(auditoriumId) || auditoriumId < 1 || !startAts.length || startAts.some((value) => !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value))) return jsonError("Each selected cinema needs an active screen and at least one valid date/time.");
    const submittedPrices = schedule?.prices;
    const prices = submittedPrices && typeof submittedPrices === "object" && !Array.isArray(submittedPrices)
      ? Object.fromEntries(Object.entries(submittedPrices).map(([category, price]) => [category, Number(price)]))
      : null;
    if (!prices || !Object.keys(prices).length || Object.keys(prices).length > 10 || !Object.values(prices).every((price) => Number.isSafeInteger(price) && price > 0 && price <= 100000000)) return jsonError("Enter valid whole-number seat prices for every selected screen.");
    const availabilityResult = parseAvailability(schedule?.availability ?? b.availability);
    if (availabilityResult.error) return jsonError(availabilityResult.error);
    schedules.push({ cinemaId, auditoriumId, startAts, prices, availability: availabilityResult.availability });
  }
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [movies] = await connection.execute("SELECT runtime_minutes FROM movies WHERE id = ? AND status = 'published'", [movieId]);
    if (!movies[0]) { await connection.rollback(); return jsonError("Select a published movie."); }
    const movieRuntime = Number(movies[0].runtime_minutes || 120);
    if (!Number.isSafeInteger(movieRuntime) || movieRuntime < 1 || movieRuntime > 600) { await connection.rollback(); return jsonError("The movie runtime must be between 1 and 600 minutes."); }
    const runtime = movieRuntime + 20;
    // Serialize all schedule writes for a screen so concurrent requests cannot
    // both pass the same empty-slot conflict check.
    const auditoriumIds = [...new Set(schedules.map((schedule) => schedule.auditoriumId))].sort((a, b) => a - b);
    for (const auditoriumId of auditoriumIds) {
      await connection.execute("SELECT id FROM auditoriums WHERE id = ? FOR UPDATE", [auditoriumId]);
    }
    let createdCount = 0;
    let seatsCreated = 0;
    let skippedCount = 0;
    const createdCinemaIds = new Set();
    for (const schedule of schedules) {
      const [screens] = await connection.execute(`SELECT a.id, a.name, a.screen_type FROM auditoriums a JOIN cinemas c ON c.id = a.cinema_id
        WHERE a.id = ? AND a.cinema_id = ? AND a.status = 'active' AND c.status = 'active'`, [schedule.auditoriumId, schedule.cinemaId]);
      if (!screens[0]) {
        skippedCount += schedule.startAts.length;
        continue;
      }
      const [savedLayouts] = await connection.execute("SELECT layout_json FROM auditorium_seat_layouts WHERE auditorium_id = ? FOR UPDATE", [schedule.auditoriumId]);
      const seatTemplate = normalizeSeatLayout(parseStoredSeatLayout(savedLayouts[0]?.layout_json) || createDefaultSeatLayout(screens[0].screen_type, screens[0].name));
      const categories = seatTemplate.categories || [];
      const screenPrices = Object.fromEntries(categories.map((category) => [category.name, schedule.prices[category.name]]));
      if (!categories.length || !seatTemplate.rows?.length || categories.some((category) => !Number.isSafeInteger(screenPrices[category.name]) || screenPrices[category.name] <= 0)) {
        await connection.rollback();
        return jsonError("Enter a price for every seat category in the saved screen layout.");
      }
      for (const startAtValue of schedule.startAts) {
        const startAt = startAtValue.replace("T", " ");
        const [future] = await connection.execute("SELECT STR_TO_DATE(?, '%Y-%m-%d %H:%i') > NOW() AS is_future", [startAt]);
        if (Number(future[0].is_future) !== 1) {
          skippedCount++;
          continue;
        }
        const [conflicts] = await connection.execute(`SELECT id FROM showtimes WHERE auditorium_id = ? AND status = 'scheduled'
          AND start_at < DATE_ADD(STR_TO_DATE(?, '%Y-%m-%d %H:%i'), INTERVAL ? MINUTE)
          AND end_at > STR_TO_DATE(?, '%Y-%m-%d %H:%i') LIMIT 1 FOR UPDATE`, [schedule.auditoriumId, startAt, runtime, startAt]);
        if (conflicts.length) {
          skippedCount++;
          continue;
        }
        const [result] = await connection.execute(`INSERT INTO showtimes (movie_id, cinema_id, auditorium_id, start_at, end_at, public_visibility, manual_booking_enabled, announcement_at, booking_opens_at, booking_closes_at)
          VALUES (?, ?, ?, ?, DATE_ADD(?, INTERVAL ? MINUTE), ?, ?, ?, ?, ?)`, [movieId, schedule.cinemaId, schedule.auditoriumId, startAt, startAt, runtime, schedule.availability.publicVisibility ? 1 : 0, schedule.availability.manualBookingEnabled ? 1 : 0, sqlDateTime(schedule.availability.announcementAt), sqlDateTime(schedule.availability.bookingOpensAt), sqlDateTime(schedule.availability.bookingClosesAt)]);
        await connection.execute("INSERT INTO showtime_seat_layouts (showtime_id, layout_json) VALUES (?, ?)", [result.insertId, JSON.stringify(seatTemplate)]);
        const seatLayout = makeShowtimeSeats(seatTemplate, screenPrices);
        const seatTuple = "(?, ?, ?, ?, ?, ?, ?, ?)";
        for (let offset = 0; offset < seatLayout.length; offset += 300) {
          const seatValues = seatLayout.slice(offset, offset + 300).flatMap((seat) => [result.insertId, seat.rowLabel, seat.rowOrder, seat.seatNumber, seat.columnPosition, seat.category, seat.categoryColor, seat.price]);
          const batchSize = seatValues.length / 8;
          await connection.execute(`INSERT INTO showtime_seats (showtime_id, row_label, layout_row, seat_number, layout_column, category, category_color, price) VALUES ${Array(batchSize).fill(seatTuple).join(",")}`, seatValues);
        }
        seatsCreated += seatLayout.length;
        await writeAudit(connection, user.id, "showtime.created", "showtime", result.insertId, { cinemaId: schedule.cinemaId, auditoriumId: schedule.auditoriumId, startAt: startAtValue });
        createdCount++;
        createdCinemaIds.add(schedule.cinemaId);
      }
    }
    await connection.commit();
    if (!createdCount) return NextResponse.json({ message: "No screenings were created. All selected time slots were unavailable.", created: 0, skippedCount }, { status: 409 });
    return NextResponse.json({ created: createdCount, cinemaCount: createdCinemaIds.size, seatsCreated, skippedCount }, { status: 201 });
  } catch { await connection.rollback(); return jsonError("Could not create showtime. Check that the auditorium schedule does not conflict.", 500); }
  finally { connection.release(); }
}

