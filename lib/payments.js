// Payment helpers shared by customer checkout, counter sales and payment verification.

export const COUNTER_METHODS = ["cash", "card_terminal", "promptpay"];

export function paymentConfig() {
  return {
    demo: process.env.DEMO_PAYMENT_ENABLED !== "false",
    promptpay: Boolean(process.env.PROMPTPAY_ID),
  };
}

// Minutes the seats stay held after a customer says "I have transferred" (staff need time to verify).
export function verifyMinutes() {
  const n = Number(process.env.PAYMENT_VERIFY_MINUTES || 30);
  return Number.isFinite(n) && n >= 5 && n <= 240 ? Math.round(n) : 30;
}

function tlv(id, value) {
  return `${id}${String(value.length).padStart(2, "0")}${value}`;
}

function crc16(text) {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i += 1) {
    crc ^= text.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

// Thai PromptPay (EMVCo) payload. PROMPTPAY_ID = mobile number (10 digits), national/tax ID (13) or e-wallet ID (15).
export function promptPayPayload(amount, id = process.env.PROMPTPAY_ID) {
  const digits = String(id || "").replace(/\D/g, "");
  let target;
  if (digits.length === 10) target = tlv("01", `0066${digits.slice(1)}`);
  else if (digits.length === 13) target = tlv("02", digits);
  else if (digits.length === 15) target = tlv("03", digits);
  else return null;
  const dynamic = Number(amount) > 0;
  const body = tlv("00", "01") + tlv("01", dynamic ? "12" : "11")
    + tlv("29", tlv("00", "A000000677010111") + target)
    + tlv("53", "764") + (dynamic ? tlv("54", Number(amount).toFixed(2)) : "") + tlv("58", "TH") + "6304";
  return body + crc16(body);
}

// Marks a booking paid: seats become booked, the payment row is written, and the promo use is counted.
export async function finalizePayment(connection, booking, { provider, transactionRef, payerRef = null, verifiedBy = null }) {
  await connection.execute("UPDATE bookings SET status = 'paid' WHERE id = ?", [booking.id]);
  await connection.execute(`UPDATE showtime_seats ss JOIN booking_seats bs ON bs.seat_id = ss.id
    SET ss.status = 'booked', ss.hold_booking_id = NULL, ss.hold_expires_at = NULL WHERE bs.booking_id = ?`, [booking.id]);
  await connection.execute(`INSERT INTO payments (booking_id, provider, status, amount, transaction_ref, payer_ref, verified_by_user_id, paid_at)
    VALUES (?, ?, 'paid', ?, ?, ?, ?, NOW())
    ON DUPLICATE KEY UPDATE provider = VALUES(provider), status = 'paid', amount = VALUES(amount),
      transaction_ref = VALUES(transaction_ref), payer_ref = COALESCE(VALUES(payer_ref), payer_ref),
      verified_by_user_id = VALUES(verified_by_user_id), paid_at = NOW()`,
  [booking.id, provider, booking.total_amount, transactionRef, payerRef, verifiedBy]);
  if (booking.promo_code) await connection.execute("UPDATE promo_codes SET used_count = used_count + 1 WHERE code = ?", [booking.promo_code]);
}
