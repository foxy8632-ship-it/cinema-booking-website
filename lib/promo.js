import { cleanText } from "@/lib/http";

export function normalizeCode(value) {
  return cleanText(value, 30).toUpperCase().replace(/[^A-Z0-9_-]/g, "");
}

// Returns { promo, discount } or { error }. The payable total never drops below 1 so a payment QR stays valid.
export async function evaluatePromo(executor, rawCode, subtotal) {
  const code = normalizeCode(rawCode);
  if (!code) return { error: "Enter a promo code." };
  const [rows] = await executor.execute(`SELECT id, code, discount_type, discount_value, min_amount FROM promo_codes
    WHERE code = ? AND status = 'active' AND (expires_at IS NULL OR expires_at > NOW())
      AND (max_uses IS NULL OR used_count < max_uses) LIMIT 1`, [code]);
  const promo = rows[0];
  if (!promo) return { error: "This promo code is invalid, expired or fully used." };
  if (subtotal < Number(promo.min_amount)) return { error: `This code needs an order of at least ${Number(promo.min_amount)}.` };
  const raw = promo.discount_type === "percent" ? (subtotal * Number(promo.discount_value)) / 100 : Number(promo.discount_value);
  const discount = Math.round(Math.min(raw, Math.max(0, subtotal - 1)) * 100) / 100;
  return { promo, discount };
}
