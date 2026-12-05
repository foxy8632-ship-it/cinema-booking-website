import { randomBytes } from "node:crypto";

let lastSweep = 0;

// Frees expired holds. Read-only endpoints are throttled to one sweep per 5s (the seat map
// already hides expired holds itself); anything that writes seats must pass { force: true }.
export async function releaseExpiredHolds(executor, { force = false } = {}) {
  const now = Date.now();
  if (!force && now - lastSweep < 5000) return;
  lastSweep = now;
  await executor.execute("UPDATE bookings SET status = 'expired' WHERE status = 'pending' AND expires_at <= NOW()");
  await executor.execute(`UPDATE payments p JOIN bookings b ON b.id = p.booking_id SET p.status = 'failed'
    WHERE b.status = 'expired' AND p.status IN ('pending', 'verifying')`);
  await executor.execute(`UPDATE showtime_seats SET status = 'available', hold_booking_id = NULL, hold_expires_at = NULL
    WHERE status = 'held' AND hold_expires_at <= NOW()`);
}

export function newReference() {
  return `RS${Date.now().toString(36).toUpperCase()}${randomBytes(3).toString("hex").toUpperCase()}`.slice(0, 20);
}

// Locks a booking row and reports whether its seat hold can still be paid.
export async function lockBooking(connection, id) {
  const [rows] = await connection.execute(`SELECT b.*, s.cinema_id, (b.expires_at > NOW()) AS hold_valid,
      (s.start_at > NOW() AND s.status = 'scheduled') AS showtime_valid
    FROM bookings b JOIN showtimes s ON s.id = b.showtime_id WHERE b.id = ? FOR UPDATE`, [id]);
  return rows[0] || null;
}

export async function holdIsIntact(connection, booking) {
  if (booking.status !== "pending" || Number(booking.hold_valid) !== 1 || Number(booking.showtime_valid) !== 1) return false;
  const [[held]] = await connection.execute("SELECT COUNT(*) AS n FROM showtime_seats WHERE hold_booking_id = ? AND status = 'held'", [booking.id]);
  const [[wanted]] = await connection.execute("SELECT COUNT(*) AS n FROM booking_seats WHERE booking_id = ?", [booking.id]);
  return Number(wanted.n) > 0 && Number(held.n) === Number(wanted.n);
}

export async function releaseBooking(connection, id, status, reason = null) {
  await connection.execute("UPDATE bookings SET status = ?, cancel_reason = COALESCE(?, cancel_reason) WHERE id = ?", [status, reason, id]);
  await connection.execute(`UPDATE showtime_seats ss JOIN booking_seats bs ON bs.seat_id = ss.id
    SET ss.status = 'available', ss.hold_booking_id = NULL, ss.hold_expires_at = NULL WHERE bs.booking_id = ?`, [id]);
}
