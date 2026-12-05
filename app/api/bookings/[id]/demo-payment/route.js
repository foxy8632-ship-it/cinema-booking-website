import { POST as createPayment } from "../pay/route.js";

// Keep the original endpoint working for clients that still submit demo payments
// through /api/bookings/:id/demo-payment. New checkout uses /pay with a method field.
export async function POST(request, context) {
  const body = await request.json().catch(() => ({}));
  const headers = new Headers(request.headers);
  headers.set("content-type", "application/json");
  headers.delete("content-length");
  const demoRequest = new Request(request.url, {
    method: "POST",
    headers,
    body: JSON.stringify({ ...body, method: "demo" }),
  });
  return createPayment(demoRequest, context);
}
