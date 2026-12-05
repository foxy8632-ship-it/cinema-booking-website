"use client";

import { useEffect, useMemo, useState } from "react";
import { formatDateTime, formatMoney } from "@/lib/format";
import { readApiResponse } from "@/lib/api-response";
import PaymentVerifier from "@/app/components/PaymentVerifier";

export default function AdminBookingsManager() {
  const [bookings, setBookings] = useState([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busyBookingId, setBusyBookingId] = useState(null);

  async function load() {
    const response = await fetch("/api/admin/bookings");
    const data = await readApiResponse(response, "Could not load bookings.");
    setBookings(data.bookings);
  }

  useEffect(() => { load().catch((err) => setError(err.message)); }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? bookings.filter((b) => `${b.reference} ${b.customer_name} ${b.customer_email} ${b.movie_title}`.toLowerCase().includes(q)) : bookings;
  }, [bookings, query]);

  async function decideRefund(booking, decision) {
    const verb = decision === "approved" ? "approve" : "decline";
    const existing = booking.refund_decision ? ` Current decision: ${booking.refund_decision}.` : "";
    if (!window.confirm(`Record a decision to ${verb} the refund for booking ${booking.reference}?${existing} No money is transferred by this demo.`)) return;
    setError(""); setMessage(""); setBusyBookingId(booking.id);
    try {
      const response = await fetch(`/api/admin/bookings/${booking.id}/refund-decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      await readApiResponse(response, "Could not save refund decision.");
      setMessage(`Refund decision for ${booking.reference}: ${decision}.`);
      await load();
    } catch (err) { setError(err.message); }
    finally { setBusyBookingId(null); }
  }

  return <section className="admin-panel">
    <div className="booking-admin-tools">
      <p className="admin-note">Review recent booking, payment, and ticket records. For `refund_pending` payments, choose approve or decline. This records the Admin decision only; it does not transfer money.</p>
      <input aria-label="Search bookings" placeholder="Search reference, customer or movie" value={query} onChange={(e) => setQuery(e.target.value)} />
      <a className="button button-small" href="/api/admin/bookings/export" download>Export CSV (30 days)</a>
    </div>
    <PaymentVerifier onChanged={() => load().catch((err) => setError(err.message))} />
    {error && <div className="notice notice-error">{error}</div>}
    {message && <div className="notice notice-success">{message}</div>}
    <div className="admin-table-wrap"><table className="admin-table">
      <thead><tr><th>Reference</th><th>Customer</th><th>Screening</th><th>Seats</th><th>Total</th><th>Booking / payment</th></tr></thead>
      <tbody>{filtered.map((b) => <tr key={b.id}>
        <td><strong>{b.reference}</strong><br /><small>{formatDateTime(b.created_at)}</small></td>
        <td>{b.customer_name}<br /><small>{b.customer_email}</small></td>
        <td>{b.movie_title}<br /><small>{b.cinema_name} · {b.auditorium_name}<br />{formatDateTime(b.start_at)}</small></td>
        <td>{b.seats || "—"}</td>
        <td>{formatMoney(b.total_amount)}{Number(b.discount_amount) > 0 && <><br /><small>Promo {b.promo_code} −{formatMoney(b.discount_amount)}</small></>}</td>
        <td>
          <span className={`admin-status admin-status-${b.status}`}>{b.status}</span><br />
          <small>Payment: {b.payment_status || "—"}{b.payment_provider ? ` · ${b.payment_provider.replace("_", " ")}` : ""}</small>
          {b.payment_status === "refund_pending" && <div className="refund-decision">
            <small>Admin decision: <strong>{b.refund_decision || "not decided"}</strong></small>
            {b.refund_decided_at && <small>{formatDateTime(b.refund_decided_at)}</small>}
            <div className="refund-actions">
              <button className="button button-small" disabled={busyBookingId === b.id} onClick={() => decideRefund(b, "approved")}>{b.refund_decision === "approved" ? "Approved" : "Approve refund"}</button>
              <button className="button button-small button-danger" disabled={busyBookingId === b.id} onClick={() => decideRefund(b, "declined")}>{b.refund_decision === "declined" ? "Declined" : "Decline"}</button>
            </div>
          </div>}
          {b.cancel_reason && <><br /><small>{b.cancel_reason}</small></>}
        </td>
      </tr>)}</tbody>
    </table>{!filtered.length && <p className="muted">No matching bookings.</p>}</div>
  </section>;
}
