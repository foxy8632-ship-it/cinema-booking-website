export function formatMoney(value) {
  const currency = process.env.NEXT_PUBLIC_CURRENCY || "THB";
  const amount = Number(value || 0);
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toLocaleString("en-US")}`;
  }
}

export function parseCinemaDateTime(value) {
  if (!value) return null;
  if (value instanceof Date) return value;
  const text = String(value);
  const localDateTime = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(text);
  const date = new Date(localDateTime ? `${text.replace(" ", "T")}+07:00` : text);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDateTime(value) {
  if (!value) return "Time to be announced";
  const date = parseCinemaDateTime(value);
  if (!date) return String(value);
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" }).format(date);
}
