import { pool } from "@/lib/db";

let ready;
export async function ensureShowtimeAvailabilitySchema() {
  if (!ready) {
    ready = (async () => {
      const [columns] = await pool.execute("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='showtimes'");
      const names = new Set(columns.map((column) => column.COLUMN_NAME));
      if (!names.has("public_visibility")) await pool.execute("ALTER TABLE showtimes ADD COLUMN public_visibility TINYINT(1) NOT NULL DEFAULT 1 AFTER status");
      if (!names.has("manual_booking_enabled")) await pool.execute("ALTER TABLE showtimes ADD COLUMN manual_booking_enabled TINYINT(1) NOT NULL DEFAULT 1 AFTER public_visibility");
      if (!names.has("announcement_at")) await pool.execute("ALTER TABLE showtimes ADD COLUMN announcement_at DATETIME NULL AFTER manual_booking_enabled");
      if (!names.has("booking_opens_at")) await pool.execute("ALTER TABLE showtimes ADD COLUMN booking_opens_at DATETIME NULL AFTER announcement_at");
      if (!names.has("booking_closes_at")) await pool.execute("ALTER TABLE showtimes ADD COLUMN booking_closes_at DATETIME NULL AFTER booking_opens_at");
    })();
  }
  try { await ready; } catch (error) { ready = null; throw error; }
}

export function availabilityStatusSql(alias = "s") {
  return `CASE
    WHEN ${alias}.public_visibility=0 OR (${alias}.announcement_at IS NOT NULL AND ${alias}.announcement_at>NOW()) THEN 'hidden'
    WHEN ${alias}.manual_booking_enabled=0 OR (${alias}.booking_closes_at IS NOT NULL AND ${alias}.booking_closes_at<=NOW()) THEN 'booking_closed'
    WHEN ${alias}.booking_opens_at IS NOT NULL AND ${alias}.booking_opens_at>NOW() THEN 'announced'
    ELSE 'booking_open' END`;
}

export function isValidAvailabilityDate(value) {
  if (value === null || value === "") return true;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return false;
  const [date, time] = value.split("T");
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  if (year < 1000 || month < 1 || month > 12 || hour > 23 || minute > 59) return false;
  const parsed = new Date(year, month - 1, day, hour, minute);
  return parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day
    && parsed.getHours() === hour && parsed.getMinutes() === minute;
}

export function sqlDateTime(value) {
  return value ? String(value).replace("T", " ") : null;
}

