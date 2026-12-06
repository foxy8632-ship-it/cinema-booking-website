import { makeShowtimeSeats } from "@/lib/seat-layouts";

const seatKey = (rowLabel, seatNumber) => `${rowLabel}:${Number(seatNumber)}`;

export async function applyLayoutToUnbookedShowtime(connection, showtimeId, layout) {
  const [existingSeats] = await connection.execute(`SELECT id,row_label,seat_number,layout_row,category,price,status,hold_booking_id,layout_active
    FROM showtime_seats WHERE showtime_id=? FOR UPDATE`, [showtimeId]);
  const [bookingReferences] = await connection.execute(`SELECT bs.id FROM booking_seats bs
    JOIN showtime_seats ss ON ss.id=bs.seat_id WHERE ss.showtime_id=? LIMIT 1`, [showtimeId]);
  if (bookingReferences.length || existingSeats.some((seat) => seat.status !== "available" || seat.hold_booking_id)) {
    return { updated: false };
  }

  const currentPrices = new Map();
  for (const seat of existingSeats) {
    if (Number(seat.layout_active) !== 1 || currentPrices.has(seat.category)) continue;
    currentPrices.set(seat.category, Number(seat.price));
  }
  const prices = Object.fromEntries(layout.categories.map((category) => [
    category.name,
    currentPrices.get(category.name) ?? Number(category.price),
  ]));
  const desiredSeats = makeShowtimeSeats(layout, prices);
  const existingByPosition = new Map(existingSeats.map((seat) => [seatKey(seat.row_label, seat.seat_number), seat]));

  // Keep every existing seat row and ID. Seats omitted from the new design are
  // retired from customer selection instead of deleted, preserving references.
  await connection.execute("UPDATE showtime_seats SET layout_active=0 WHERE showtime_id=?", [showtimeId]);
  for (const seat of desiredSeats) {
    const existing = existingByPosition.get(seatKey(seat.rowLabel, seat.seatNumber));
    if (existing) {
      await connection.execute(`UPDATE showtime_seats SET layout_row=?,layout_column=?,category=?,category_color=?,price=?,layout_active=1
        WHERE id=?`, [seat.rowOrder, seat.columnPosition, seat.category, seat.categoryColor, seat.price, existing.id]);
    } else {
      await connection.execute(`INSERT INTO showtime_seats
        (showtime_id,row_label,layout_row,seat_number,layout_column,category,category_color,price,layout_active)
        VALUES (?,?,?,?,?,?,?,?,1)`, [showtimeId, seat.rowLabel, seat.rowOrder, seat.seatNumber, seat.columnPosition, seat.category, seat.categoryColor, seat.price]);
    }
  }
  await connection.execute(`INSERT INTO showtime_seat_layouts (showtime_id,layout_json) VALUES (?,?)
    ON DUPLICATE KEY UPDATE layout_json=VALUES(layout_json)`, [showtimeId, JSON.stringify(layout)]);
  return { updated: true, seatCount: desiredSeats.length };
}
