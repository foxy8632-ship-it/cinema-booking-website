import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { newReference, releaseExpiredHolds } from "@/lib/bookings";
import { COUNTER_METHODS, finalizePayment } from "@/lib/payments";
import { evaluatePromo } from "@/lib/promo";
import { cleanText, jsonError } from "@/lib/http";
import { availabilityStatusSql, ensureShowtimeAvailabilitySchema } from "@/lib/showtime-availability";
import { ensureSeatLayoutSchema, parseStoredSeatLayout } from "@/lib/seat-layout-schema";

export async function POST(request) {
  const { user, error } = await requirePermission(request, "booking:create-counter");
  if (error) return error;
  if (!user.assigned_cinema_id) return jsonError("Ask an Admin to assign your cinema.", 403);
  const b = await request.json().catch(() => ({}));
  const showtimeId = Number(b.showtimeId);
  const seatIds = [...new Set((Array.isArray(b.seatIds) ? b.seatIds : []).map(Number).filter(Number.isSafeInteger))];
  const email = cleanText(b.email, 190).toLowerCase();
  const method = COUNTER_METHODS.includes(b.paymentMethod) ? b.paymentMethod : "cash";
  if (!Number.isSafeInteger(showtimeId) || !seatIds.length || seatIds.length > 8) return jsonError("Choose between 1 and 8 seats.");
  await ensureShowtimeAvailabilitySchema();
  await ensureSeatLayoutSchema();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await releaseExpiredHolds(connection, { force: true });
    const [shows] = await connection.execute(`SELECT s.id, s.cinema_id,(${availabilityStatusSql()}) AS availability_status FROM showtimes s
      JOIN cinemas c ON c.id = s.cinema_id JOIN movies m ON m.id = s.movie_id
      WHERE s.id = ? AND s.status = 'scheduled' AND s.start_at > NOW() AND c.status = 'active' AND m.status = 'published' FOR UPDATE`, [showtimeId]);
    if (!shows[0] || String(shows[0].cinema_id) !== String(user.assigned_cinema_id)) { await connection.rollback(); return jsonError("That showtime is outside your assigned cinema.", 403); }
    if (shows[0].availability_status !== "booking_open") { await connection.rollback(); return jsonError("Bookings are not open for this showtime.", 409); }
    let customer;
    if (email) {
      const [customers] = await connection.execute("SELECT id FROM users WHERE email = ? AND role = 'customer' AND status = 'active' FOR UPDATE", [email]);
      customer = customers[0];
      if (!customer) { await connection.rollback(); return jsonError("No active Customer account was found for that email.", 404); }
    }
    const marks = seatIds.map(() => "?").join(",");
    const [seats] = await connection.execute(`SELECT id, row_label, seat_number, category, price FROM showtime_seats WHERE showtime_id = ? AND id IN (${marks}) AND status = 'available' AND layout_active=1 FOR UPDATE`, [showtimeId, ...seatIds]);
    if (seats.length !== seatIds.length) { await connection.rollback(); return jsonError("One or more seats are no longer available.", 409); }
    const [layoutRows] = await connection.execute("SELECT layout_json FROM showtime_seat_layouts WHERE showtime_id=?", [showtimeId]);
    const layout = parseStoredSeatLayout(layoutRows[0]?.layout_json);
    const pairedCategories = new Set((layout?.categories || []).filter((category) => category.paired).map((category) => category.name));
    const pairedSeats = new Map();
    for (const row of layout?.rows || []) {
      const grouped = new Map();
      for (const seat of row.seats || []) {
        if (!layout.categories.find((category) => category.id === seat.categoryId)?.paired) continue;
        const seatsInGroup = grouped.get(seat.categoryId) || [];
        seatsInGroup.push(seat);
        grouped.set(seat.categoryId, seatsInGroup);
      }
      for (const seatsInGroup of grouped.values()) {
        seatsInGroup.sort((a, b) => Number(a.position) - Number(b.position));
        for (let index = 0; index + 1 < seatsInGroup.length; index += 2) {
          pairedSeats.set(`${row.label}:${seatsInGroup[index].number}`, `${row.label}:${seatsInGroup[index + 1].number}`);
          pairedSeats.set(`${row.label}:${seatsInGroup[index + 1].number}`, `${row.label}:${seatsInGroup[index].number}`);
        }
      }
    }
    const selectedSeats = new Set(seats.map((seat) => `${seat.row_label}:${seat.seat_number}`));
    if (seats.some((seat) => pairedCategories.has(seat.category) && (!pairedSeats.has(`${seat.row_label}:${seat.seat_number}`) || !selectedSeats.has(pairedSeats.get(`${seat.row_label}:${seat.seat_number}`))))) {
      await connection.rollback();
      return jsonError("Select both seats in each paired-seat group.", 409);
    }
    const subtotal = seats.reduce((sum, seat) => sum + Number(seat.price), 0);
    let promoCode = null, discount = 0;
    if (cleanText(b.promoCode, 30)) {
      const result = await evaluatePromo(connection, b.promoCode, subtotal);
      if (result.error) { await connection.rollback(); return jsonError(result.error, 422); }
      promoCode = result.promo.code; discount = result.discount;
    }
    const total = subtotal - discount;
    const reference = newReference();
    if (!customer) {
      const guestEmail = `walkin-${reference.toLowerCase()}@walkin.invalid`;
      const [guest] = await connection.execute("INSERT INTO users (fullname, email, password_hash, role) VALUES ('Walk-in guest', ?, ?, 'customer')", [guestEmail, await bcrypt.hash(randomBytes(32).toString("hex"), 10)]);
      customer = { id: guest.insertId };
    }
    const [created] = await connection.execute(`INSERT INTO bookings (reference, user_id, showtime_id, created_by_user_id, status, total_amount, promo_code, discount_amount)
      VALUES (?, ?, ?, ?, 'paid', ?, ?, ?)`, [reference, customer.id, showtimeId, user.id, total, promoCode, discount]);
    for (const seat of seats) {
      await connection.execute("INSERT INTO booking_seats (booking_id, seat_id, price_snapshot) VALUES (?, ?, ?)", [created.insertId, seat.id, seat.price]);
    }
    await finalizePayment(connection, { id: created.insertId, total_amount: total, promo_code: promoCode }, { provider: method, transactionRef: `COUNTER-${reference}`, verifiedBy: user.id });
    await writeAudit(connection, user.id, "booking.counter_created", "booking", created.insertId, { showtimeId, seatIds, method, promoCode });
    await connection.commit();
    return NextResponse.json({ booking: { id: created.insertId, reference, total_amount: total, discount_amount: discount, payment_method: method } }, { status: 201 });
  } catch { await connection.rollback(); return jsonError("Could not complete the counter booking.", 500); }
  finally { connection.release(); }
}
