"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { formatDateTime, formatMoney } from "@/lib/format";
import { readApiResponse } from "@/lib/api-response";

const clock = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
const post = (url, body, method = "POST") => fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }).then((r) => readApiResponse(r, "Request failed."));

export default function CheckoutPanel({ bookingId }) {
  const router = useRouter();
  const [booking, setBooking] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState("");
  const [code, setCode] = useState("");
  const [payerRef, setPayerRef] = useState("");
  const [left, setLeft] = useState(0);
  const [qr, setQr] = useState("");

  const load = useCallback(async () => {
    const response = await fetch(`/api/bookings/${bookingId}`);
    const data = await readApiResponse(response, "Could not load booking.");
    setBooking(data.booking);
    setLeft(Number(data.booking.seconds_left) || 0);
    return data.booking;
  }, [bookingId]);

  useEffect(() => { load().catch((err) => setError(err.message)); }, [load]);
  useEffect(() => { const t = setInterval(() => setLeft((v) => Math.max(0, v - 1)), 1000); return () => clearInterval(t); }, []);

  const verifying = booking?.status === "pending" && booking?.payment_status === "verifying";
  useEffect(() => {
    if (booking?.status === "paid" || booking?.status === "checked_in") router.replace(`/account/tickets?reference=${encodeURIComponent(booking.reference)}`);
  }, [booking?.status, booking?.reference, router]);
  useEffect(() => {
    if (!verifying) return undefined;
    const t = setInterval(() => load().catch(() => {}), 8000);
    return () => clearInterval(t);
  }, [verifying, load]);

  const payload = booking?.promptpay_payload || "";
  useEffect(() => {
    if (!payload) return undefined;
    let active = true;
    QRCode.toDataURL(payload, { width: 220, margin: 1, errorCorrectionLevel: "M" }).then((url) => { if (active) setQr(url); }).catch(() => { if (active) setQr(""); });
    return () => { active = false; };
  }, [payload]);

  async function run(task) {
    setBusy(true); setError("");
    try { await task(); } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  const applyPromo = () => run(async () => { await post(`/api/bookings/${bookingId}/promo`, { code }); setCode(""); await load(); });
  const removePromo = () => run(async () => { await post(`/api/bookings/${bookingId}/promo`, null, "DELETE"); await load(); });
  const pay = (chosen) => run(async () => {
    const data = await post(`/api/bookings/${bookingId}/pay`, { method: chosen, payerRef });
    if (data.booking.status === "paid") router.push(`/account/tickets?reference=${encodeURIComponent(data.booking.reference)}`);
    else await load();
  });

  if (error && !booking) return <div className="page-wrap"><div className="notice notice-error">{error}</div></div>;
  if (!booking) return <div className="page-wrap"><p className="muted">Loading checkout...</p></div>;

  const options = booking.payment_options;
  const methods = options ? [options.promptpay && "promptpay", options.demo && "demo"].filter(Boolean) : [];
  const chosen = methods.includes(method) ? method : methods[0];
  const pending = booking.status === "pending";
  const expired = booking.status === "expired" || (pending && left <= 0);
  const done = booking.status === "paid" || booking.status === "checked_in";

  return (
    <div className="page-wrap checkout-page">
      <div><p className="eyebrow">CHECKOUT</p><h1>Review your booking</h1>
        {pending && !expired && <p className="muted">{verifying ? "Seats are held while the cinema checks your transfer: " : "Complete payment within "}<strong className="hold-timer">{clock(left)}</strong></p>}
      </div>
      <div className="checkout-card">
        <div className="checkout-film"><div className="small-poster">{booking.movie_title?.slice(0, 1)}</div><div><strong>{booking.movie_title}</strong><span>{booking.cinema_name} · {booking.auditorium_name}</span><span>{formatDateTime(booking.start_at)}</span></div></div>
        <div className="checkout-seats"><span>Seats</span><strong>{booking.seats.map((seat) => `${seat.row_label}${seat.seat_number}`).join(", ")}</strong></div>
        {Number(booking.discount_amount) > 0 && <><div className="price-line"><span>Subtotal</span><span>{formatMoney(booking.subtotal)}</span></div><div className="price-line price-discount"><span>Promo {booking.promo_code}{pending && !verifying && <button className="link-button" onClick={removePromo} disabled={busy}>remove</button>}</span><span>− {formatMoney(booking.discount_amount)}</span></div></>}
        <div className="summary-total"><span>Total</span><strong>{formatMoney(booking.total_amount)}</strong></div>
        {error && <div className="notice notice-error">{error}</div>}

        {done && <div className="notice notice-success">Payment recorded. Your ticket is ready.</div>}
        {expired && !done && <div className="notice notice-error">This booking expired and the seats were released. <Link className="text-link" href="/movies">Choose seats again</Link></div>}
        {["cancelled"].includes(booking.status) && <div className="notice notice-error">This booking was cancelled{booking.cancel_reason ? `: ${booking.cancel_reason}` : "."}</div>}

        {verifying && !expired && <div className="notice notice-success"><strong>Transfer submitted — waiting for confirmation</strong><span>Reference {booking.payer_ref}. This page updates automatically; you can also find the ticket under My Tickets once confirmed.</span></div>}

        {pending && !verifying && !expired && (methods.length ? <>
          <div className="promo-row"><input aria-label="Promo code" placeholder="Promo code" value={code} maxLength={30} onChange={(e) => setCode(e.target.value.toUpperCase())} /><button className="button button-small button-quiet" onClick={applyPromo} disabled={busy || !code.trim()}>Apply</button></div>
          <div className="method-tabs" role="tablist">{methods.map((m) => <button key={m} role="tab" aria-selected={chosen === m} className={chosen === m ? "method-tab active" : "method-tab"} onClick={() => setMethod(m)}>{m === "promptpay" ? "PromptPay QR" : "Demo payment"}</button>)}</div>
          {chosen === "promptpay" && <div className="promptpay-box">
            {payload && qr ? <img src={qr} alt={`PromptPay QR for ${formatMoney(booking.total_amount)}`} width="220" height="220" /> : <div className="qr-fallback">Generating QR…</div>}
            <ol><li>Scan the QR with your banking app. The amount is filled in: <strong>{formatMoney(booking.total_amount)}</strong>.</li><li>After transferring, type the transaction reference shown in your app.</li><li>Cinema staff confirm the transfer and your ticket is issued.</li></ol>
            <label>Transfer reference<input value={payerRef} maxLength={40} onChange={(e) => setPayerRef(e.target.value)} placeholder="e.g. 0123456789AB" /></label>
            <button className="button button-wide" onClick={() => pay("promptpay")} disabled={busy || payerRef.trim().length < 4}>{busy ? "Submitting..." : "I have transferred"}</button>
          </div>}
          {chosen === "demo" && <><button className="button button-wide" onClick={() => pay("demo")} disabled={busy}>{busy ? "Completing..." : "Pay now (demo)"}</button><p className="fine-print">Demo checkout only. No card details are requested or stored.</p></>}
        </> : <div className="notice notice-error">No online payment method is configured. Please pay at the cinema counter.</div>)}
        <Link className="back-link centered" href="/movies">Return to movies</Link>
      </div>
    </div>
  );
}
