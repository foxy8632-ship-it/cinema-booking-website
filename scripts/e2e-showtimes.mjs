import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mysql from "mysql2/promise";

const baseUrl = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const adminEmail = process.env.ADMIN_EMAIL;
const adminPassword = process.env.ADMIN_PASSWORD;
const e2eUrl = new URL(baseUrl);

if (!adminEmail || !adminPassword) {
  throw new Error("Set the isolated E2E admin credentials before running this test.");
}
if (!["localhost", "127.0.0.1"].includes(e2eUrl.hostname) || process.env.DB_NAME !== "cinema_booking_e2e") {
  throw new Error("Showtime E2E may only run against localhost and the disposable cinema_booking_e2e database.");
}

const testDb = await mysql.createConnection({
  host: process.env.DB_HOST || "127.0.0.1",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME,
  timezone: "+07:00",
});
await testDb.query("SET time_zone = '+07:00'");
const [[databaseIdentity]] = await testDb.query("SELECT DATABASE() AS name");
assert.equal(databaseIdentity.name, "cinema_booking_e2e", "The E2E database connection must be disposable");

async function request(path, { method = "GET", body, cookie } = {}) {
  const response = await fetch(new URL(path, baseUrl), {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`${method} ${path} returned non-JSON (${response.status}): ${text.slice(0, 200)}`);
  }
  return { response, data };
}

function expectStatus(result, expected, label) {
  assert.equal(
    result.response.status,
    expected,
    `${label}: expected HTTP ${expected}, received ${result.response.status} (${result.data.message || "no message"})`,
  );
}

function bangkokParts(date) {
  return Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Bangkok",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date).filter((part) => part.type !== "literal").map((part) => [part.type, part.value]),
  );
}

function dateOffset(days) {
  const today = bangkokParts(new Date());
  const date = new Date(Date.UTC(Number(today.year), Number(today.month) - 1, Number(today.day) + days));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

function minutesAhead(minutes) {
  const parts = bangkokParts(new Date(Date.now() + minutes * 60_000));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

function sqlDateTime(value) {
  return String(value).replace("T", " ");
}

async function signIn(email, password) {
  const result = await request("/api/login", {
    method: "POST",
    body: { email, password },
  });
  expectStatus(result, 200, `Sign in ${email}`);
  const setCookie = result.response.headers.get("set-cookie");
  assert.ok(setCookie, "Sign in should set the session cookie");
  return setCookie.split(";")[0];
}

async function adminRequest(cookie, path, method = "GET", body) {
  return request(path, { method, body, cookie });
}

async function main() {
  const adminCookie = await signIn(adminEmail, adminPassword);
  const adminData = await adminRequest(adminCookie, "/api/admin/showtimes");
  expectStatus(adminData, 200, "Load admin showtime scheduler");

  const movie = adminData.data.movies.find((item) => item.status === "published") || adminData.data.movies[0];
  assert.ok(movie, "The isolated database should contain a published movie");
  const cinema = adminData.data.cinemas.find((item) => item.auditoriums?.length);
  assert.ok(cinema, "The isolated database should contain an active cinema screen");
  const auditorium = cinema.auditoriums[0];
  const prices = Object.fromEntries((auditorium.categories || []).map((category) => [category.name, 150]));
  assert.ok(Object.keys(prices).length > 0, "The selected screen should have priced seat categories");

  const targetSlots = [
    `${dateOffset(4)}T10:00`,
    `${dateOffset(5)}T10:00`,
    `${dateOffset(6)}T10:00`,
  ];
  const availability = {
    publicVisibility: true,
    manualBookingEnabled: true,
    announcementAt: null,
    bookingOpensAt: minutesAhead(60),
    bookingClosesAt: minutesAhead(60 * 48),
  };

  const created = await adminRequest(adminCookie, "/api/admin/showtimes", "POST", {
    movieId: movie.id,
    schedules: [{
      cinemaId: cinema.id,
      auditoriumId: auditorium.auditorium_id,
      startAts: targetSlots,
      prices,
      availability,
    }],
  });
  expectStatus(created, 201, "Create three future showtimes");
  assert.equal(created.data.created, 3, "All three isolated showtimes should be created");

  const refreshedAdmin = await adminRequest(adminCookie, "/api/admin/showtimes");
  expectStatus(refreshedAdmin, 200, "Refresh admin showtime scheduler");
  const createdShows = targetSlots.map((slot) => {
    const match = refreshedAdmin.data.showtimes.find((show) =>
      String(show.start_at).startsWith(sqlDateTime(slot))
      && String(show.auditorium_id) === String(auditorium.auditorium_id),
    );
    assert.ok(match, `Admin schedule should include ${slot}`);
    return match;
  });
  const [bookingShow, editShowA, editShowB] = createdShows;

  const originalSeatMap = await request(`/api/showtimes/${bookingShow.id}/seats`);
  expectStatus(originalSeatMap, 200, "Load the original layout for a future showtime");
  const seatLayoutData = await adminRequest(adminCookie, "/api/admin/seat-layouts");
  expectStatus(seatLayoutData, 200, "Load screen layouts before updating one");
  const targetScreen = seatLayoutData.data.cinemas.flatMap((item) => item.auditoriums || [])
    .find((item) => String(item.id) === String(auditorium.auditorium_id));
  assert.ok(targetScreen, "The scheduled screen should appear in the seat layout editor");
  const baseCategory = targetScreen.layout.categories.find((category) => !category.paired) || targetScreen.layout.categories[0];
  const firstRow = targetScreen.layout.rows[0];
  const secondRow = targetScreen.layout.rows[1];
  assert.ok(firstRow && secondRow && firstRow.seats.length >= 2 && secondRow.seats.length >= 2, "The starting layout should have two rows with seats");
  const customLayout = {
    ...targetScreen.layout,
    presetName: "E2E customer layout",
    columnCount: 3,
    categories: [{ ...baseCategory, paired: false }],
    aisles: [{ id: "e2e-center-aisle", afterPosition: 1, width: 2 }],
    screen: { width: 82, distance: 48, alignment: "center" },
    rows: [
      { ...firstRow, leftMargin: 1, rightMargin: 2, spacingAfter: 1, seats: [
        { number: 1, position: 1, categoryId: baseCategory.id },
        { number: 2, position: 3, categoryId: baseCategory.id },
      ] },
      { ...secondRow, leftMargin: 0, rightMargin: 0, spacingAfter: 0, seats: [
        { number: 1, position: 1, categoryId: baseCategory.id },
        { number: 2, position: 2, categoryId: baseCategory.id },
      ] },
    ],
  };
  const initialSeatIds = new Map(originalSeatMap.data.seats.map((item) => [`${item.row_label}:${item.seat_number}`, Number(item.id)]));
  const layoutSaved = await adminRequest(adminCookie, "/api/admin/seat-layouts", "PUT", {
    auditoriumId: auditorium.auditorium_id,
    screenName: targetScreen.name,
    layout: customLayout,
  });
  expectStatus(layoutSaved, 200, "Apply a saved screen layout to upcoming showtimes");
  assert.ok(Number(layoutSaved.data.updatedShowtimeCount) >= 3, "Unbooked upcoming showtimes should be refreshed from the screen layout");
  const customerSeatMap = await request(`/api/showtimes/${bookingShow.id}/seats`);
  expectStatus(customerSeatMap, 200, "Load the saved screen layout as a customer");
  assert.equal(customerSeatMap.data.seats.length, 4, "The customer map should show only seats in the saved layout");
  assert.equal(customerSeatMap.data.layout.rows.length, 2, "The customer map should use the saved row count");
  assert.equal(customerSeatMap.data.layout.rows[0].leftMargin, 1, "The customer map should use the saved row margin");
  assert.equal(customerSeatMap.data.layout.aisles[0].width, 2, "The customer map should use the saved aisle width");
  assert.equal(customerSeatMap.data.layout.screen.width, 82, "The customer map should use the saved screen width");
  for (const row of customLayout.rows) {
    for (const seat of row.seats) {
      const key = `${row.label}:${seat.number}`;
      assert.equal(Number(customerSeatMap.data.seats.find((item) => `${item.row_label}:${item.seat_number}` === key)?.id), initialSeatIds.get(key), `Existing seat ID ${key} should be retained`);
    }
  }
  const activeSeatIds = new Set(customerSeatMap.data.seats.map((item) => Number(item.id)));
  const retiredSeat = originalSeatMap.data.seats.find((item) => !activeSeatIds.has(Number(item.id)));
  assert.ok(retiredSeat, "Seats removed from the layout should be retired rather than deleted");
  const [[retiredSeatRecord]] = await testDb.query("SELECT layout_active FROM showtime_seats WHERE id=?", [retiredSeat.id]);
  assert.equal(Number(retiredSeatRecord.layout_active), 0, "Retired seats should remain stored but not bookable");

  const calendar = await request(`/api/movies/${movie.id}/showtimes`);
  expectStatus(calendar, 200, "Load customer showtime calendar");
  const lockedDateShow = calendar.data.showtimes.find((show) => String(show.id) === String(bookingShow.id));
  assert.ok(lockedDateShow, "An announced showtime should appear on the customer calendar");
  assert.equal(lockedDateShow.availability_status, "announced", "The future opening should lock its date for booking");
  assert.equal(Boolean(lockedDateShow.can_book), false, "The customer calendar should mark the announced showtime as locked");

  const conflict = await adminRequest(adminCookie, "/api/admin/showtimes", "POST", {
    movieId: movie.id,
    schedules: [{
      cinemaId: cinema.id,
      auditoriumId: auditorium.auditorium_id,
      startAts: [targetSlots[0]],
      prices,
      availability: { publicVisibility: true, manualBookingEnabled: true },
    }],
  });
  expectStatus(conflict, 409, "Reject an overlapping showtime on the same screen");

  const raceSlot = `${dateOffset(30)}T16:00`;
  const racePayload = {
    movieId: movie.id,
    schedules: [{ cinemaId: cinema.id, auditoriumId: auditorium.auditorium_id, startAts: [raceSlot], prices, availability }],
  };
  const concurrentCreates = await Promise.all([
    adminRequest(adminCookie, "/api/admin/showtimes", "POST", racePayload),
    adminRequest(adminCookie, "/api/admin/showtimes", "POST", racePayload),
  ]);
  assert.deepEqual(concurrentCreates.map((result) => result.response.status).sort(), [201, 409], "Only one concurrent schedule request may claim a screen slot");
  const afterConcurrentCreate = await adminRequest(adminCookie, "/api/admin/showtimes");
  expectStatus(afterConcurrentCreate, 200, "Verify concurrent showtime conflict handling");
  const raceShows = afterConcurrentCreate.data.showtimes.filter((show) =>
    String(show.movie_id) === String(movie.id)
    && String(show.auditorium_id) === String(auditorium.auditorium_id)
    && String(show.start_at).startsWith(sqlDateTime(raceSlot)),
  );
  assert.equal(raceShows.length, 1, "Concurrent scheduling must not create duplicate showtimes");
  const raceShow = raceShows[0];

  const customerEmail = `showtime-e2e-${randomUUID()}@example.test`;
  const customerPassword = "E2E-Only-Customer-Password-2026!";
  const registered = await request("/api/register", {
    method: "POST",
    body: { fullname: "Showtime E2E Customer", email: customerEmail, password: customerPassword },
  });
  expectStatus(registered, 201, "Create isolated customer account");
  const customerCookie = await signIn(customerEmail, customerPassword);

  const [[scheduleClock]] = await testDb.query(`SELECT
    DATE_FORMAT(NOW(), '%Y-%m-%d') AS today,
    DATE_FORMAT(DATE_SUB(NOW(), INTERVAL 2 MINUTE), '%Y-%m-%d') AS past_day,
    DATE_FORMAT(DATE_SUB(NOW(), INTERVAL 2 MINUTE), '%Y-%m-%d %H:%i') AS started_at,
    DATE_FORMAT(DATE_ADD(NOW(), INTERVAL 5 MINUTE), '%Y-%m-%d') AS future_day,
    TIME_FORMAT(DATE_ADD(NOW(), INTERVAL 5 MINUTE), '%H:%i') AS future_time,
    DATE_FORMAT(DATE_ADD(NOW(), INTERVAL 2 HOUR), '%Y-%m-%d %H:%i') AS future_end`);
  if (scheduleClock.today === scheduleClock.past_day && scheduleClock.today === scheduleClock.future_day) {
    await testDb.execute("UPDATE showtimes SET start_at=STR_TO_DATE(?, '%Y-%m-%d %H:%i'),end_at=STR_TO_DATE(?, '%Y-%m-%d %H:%i') WHERE id=?", [scheduleClock.started_at, scheduleClock.future_end, raceShow.id]);
    const startedEdit = await adminRequest(adminCookie, "/api/admin/showtimes/bulk", "POST", {
      action: "edit_time",
      showtimeIds: [raceShow.id],
      newTime: scheduleClock.future_time,
    });
    expectStatus(startedEdit, 409, "Reject moving a screening that has already started");
    assert.match(startedEdit.data.message, /already started/i, "Started screenings should receive a clear refusal");
  }

  const lockedSeats = await request(`/api/showtimes/${bookingShow.id}/seats`);
  expectStatus(lockedSeats, 200, "Load seat map before booking opens");
  const seat = lockedSeats.data.seats.find((item) => item.display_status === "available");
  assert.ok(seat, "The seat map should include an available seat");
  assert.equal(Boolean(lockedSeats.data.showtime.can_book), false, "Seat selection should remain locked before opening time");

  const earlyBooking = await request("/api/bookings", {
    method: "POST",
    cookie: customerCookie,
    body: { showtimeId: bookingShow.id, seatIds: [Number(seat.id)] },
  });
  expectStatus(earlyBooking, 409, "Reject a reservation before booking opens");

  const opened = await adminRequest(adminCookie, "/api/admin/showtimes/bulk", "POST", {
    action: "availability",
    showtimeIds: [bookingShow.id],
    availability: { status: "booking_open" },
  });
  expectStatus(opened, 200, "Open booking for the selected showtime");
  assert.equal(opened.data.updatedCount, 1, "One showtime should be opened");

  const openSeats = await request(`/api/showtimes/${bookingShow.id}/seats`);
  expectStatus(openSeats, 200, "Load seat map after booking opens");
  assert.equal(Boolean(openSeats.data.showtime.can_book), true, "The open showtime should be bookable");
  const availableSeat = openSeats.data.seats.find((item) => item.display_status === "available");
  assert.ok(availableSeat, "The opened seat map should include an available seat");

  const retiredSeatBooking = await request("/api/bookings", {
    method: "POST",
    cookie: customerCookie,
    body: { showtimeId: bookingShow.id, seatIds: [Number(retiredSeat.id)] },
  });
  expectStatus(retiredSeatBooking, 409, "Reject booking an ID retired from the current seat layout");

  const reservation = await request("/api/bookings", {
    method: "POST",
    cookie: customerCookie,
    body: { showtimeId: bookingShow.id, seatIds: [Number(availableSeat.id)] },
  });
  expectStatus(reservation, 201, "Reserve a customer seat");
  const reservationId = reservation.data.booking?.id;
  assert.ok(reservationId, "The successful reservation should return a booking ID");

  const heldSeats = await request(`/api/showtimes/${bookingShow.id}/seats`);
  expectStatus(heldSeats, 200, "Refresh seat map after reservation");
  assert.equal(
    heldSeats.data.seats.find((item) => String(item.id) === String(availableSeat.id))?.display_status,
    "held",
    "The selected seat should be held after reservation",
  );

  const reservedLayout = JSON.stringify(heldSeats.data.layout);
  const changedLayout = {
    ...customLayout,
    presetName: "E2E changed layout",
    rows: customLayout.rows.map((row, index) => ({ ...row, label: index === 0 ? "X" : "Y" })),
  };
  const savedDuringHold = await adminRequest(adminCookie, "/api/admin/seat-layouts", "PUT", {
    auditoriumId: auditorium.auditorium_id,
    screenName: targetScreen.name,
    layout: changedLayout,
  });
  expectStatus(savedDuringHold, 200, "Save a new screen layout while a showtime has a reservation");
  assert.ok(Number(savedDuringHold.data.preservedShowtimeCount) >= 1, "Showtimes with reservations should keep their existing layout");
  const preservedSeatMap = await request(`/api/showtimes/${bookingShow.id}/seats`);
  expectStatus(preservedSeatMap, 200, "Verify the reserved showtime seat map stays unchanged");
  assert.equal(JSON.stringify(preservedSeatMap.data.layout), reservedLayout, "A reserved showtime layout must not be replaced");
  assert.ok(preservedSeatMap.data.seats.some((item) => String(item.id) === String(availableSeat.id) && item.display_status === "held"), "The held seat ID and reservation should remain unchanged");

  const closed = await adminRequest(adminCookie, "/api/admin/showtimes/bulk", "POST", {
    action: "availability",
    showtimeIds: [bookingShow.id],
    availability: { status: "booking_closed" },
  });
  expectStatus(closed, 200, "Close booking for the selected showtime");
  const closedSeats = await request(`/api/showtimes/${bookingShow.id}/seats`);
  expectStatus(closedSeats, 200, "Load seat map after booking closes");
  assert.equal(Boolean(closedSeats.data.showtime.can_book), false, "The closed showtime should no longer be bookable");
  const lateBooking = await request("/api/bookings", {
    method: "POST",
    cookie: customerCookie,
    body: { showtimeId: bookingShow.id, seatIds: [Number(availableSeat.id)] },
  });
  expectStatus(lateBooking, 409, "Reject a reservation after booking closes");

  const edited = await adminRequest(adminCookie, "/api/admin/showtimes/bulk", "POST", {
    action: "edit_time",
    showtimeIds: [editShowA.id, editShowB.id],
    newTime: "14:30",
  });
  expectStatus(edited, 200, "Bulk edit two showtimes");
  assert.equal(edited.data.updatedCount, 2, "Both selected showtimes should be moved");

  const afterEdit = await adminRequest(adminCookie, "/api/admin/showtimes");
  expectStatus(afterEdit, 200, "Verify bulk-edited showtimes");
  for (const show of [editShowA, editShowB]) {
    const current = afterEdit.data.showtimes.find((item) => String(item.id) === String(show.id));
    assert.ok(current, `Bulk-edited showtime ${show.id} should remain scheduled`);
    assert.ok(String(current.start_at).startsWith(`${String(show.start_at).slice(0, 10)} 14:30`), "Bulk edit should update the start time");
  }

  const cancelledBatch = await adminRequest(adminCookie, "/api/admin/showtimes/bulk", "POST", {
    action: "cancel",
    showtimeIds: [editShowA.id, editShowB.id],
  });
  expectStatus(cancelledBatch, 200, "Bulk cancel two showtimes");
  assert.equal(cancelledBatch.data.cancelledCount, 2, "Both selected showtimes should be cancelled");

  const cancelledBookedShow = await adminRequest(adminCookie, "/api/admin/showtimes/bulk", "POST", {
    action: "cancel",
    showtimeIds: [bookingShow.id],
  });
  expectStatus(cancelledBookedShow, 200, "Cancel the showtime with a pending reservation");
  assert.equal(cancelledBookedShow.data.cancelledCount, 1, "The reserved showtime should be cancelled");
  const customerBookings = await request("/api/me/bookings", { cookie: customerCookie });
  expectStatus(customerBookings, 200, "Verify the cancelled booking record");
  const retainedBooking = customerBookings.data.bookings.find((item) => String(item.id) === String(reservationId));
  assert.ok(retainedBooking, "The booking record should remain available to its customer");
  assert.equal(retainedBooking.status, "cancelled", "Cancelling the showtime should preserve and cancel its reservation");

  console.log("Showtime E2E passed: showtime creation, screen layout sync, preserved seat IDs and reservations, retired seat protection, calendar locks, booking windows, seat reservation, conflicts, bulk time editing, and safe cancellation.");
}

main().finally(() => testDb.end()).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
