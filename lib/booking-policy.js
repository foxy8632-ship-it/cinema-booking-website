export function getBookingCancellationHours() {
  const configured = Number(process.env.BOOKING_CANCELLATION_HOURS || 24);
  return Number.isFinite(configured) && configured >= 0 ? configured : 24;
}
