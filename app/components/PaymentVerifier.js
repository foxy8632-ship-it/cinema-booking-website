"use client";

import { useCallback, useEffect, useState } from "react";
import { formatDateTime, formatMoney } from "@/lib/format";
import { readApiResponse } from "@/lib/api-response";

// Lists PromptPay transfers waiting for a check. Used by Cinema Staff (own cinema) and Admin (all cinemas).
export default function PaymentVerifier({ onChanged }) {
  const [payments, setPayments] = useState([]);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    const data = await readApiResponse(await fetch("/api/payments/pending"), "Could not load pending payments.");
    setPayments(data.payments);
  }, []);

  useEffect(() => {
    load().catch((err) => setError(err.message));
    const t = setInterval(() => load().catch(() => {}), 15000);
    return () => clearInterval(t);
  }, [load]);

  async function decide(payment, decision) {
    if (decision === "reject" && !window.confirm(`Reject the transfer for ${payment.reference}? The seats will be released.`)) return;
    setBusyId(payment.booking_id); setError("");
    try {
      await readApiResponse(await fetch("/api/payments/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookingId: payment.booking_id, decision }) }), "Could not record the decision.");
      await load();
      onChanged?.();
    } catch (err) { setError(err.message); await load().catch(() => {}); }
    finally { setBusyId(null); }
  }

  return (
    <section className="pay-verify">
      <p className="eyebrow">PAYMENT CHECK</p>
      <h2>PromptPay transfers to verify {payments.length > 0 && <span className="count-badge">{payments.length}</span>}</h2>
      <p className="muted">Compare the amount and transfer reference with your bank statement, then confirm or reject.</p>
      {error && <div className="notice notice-error">{error}</div>}
      {payments.map((p) => <article className="pay-item" key={p.booking_id}>
        <div><strong>{p.reference}</strong> · {formatMoney(p.total_amount)}<br /><small>{p.customer_name} · {p.movie_title} · {formatDateTime(p.start_at)}</small><br /><small>{p.cinema_name} · Seats {p.seats} · Ref <strong>{p.payer_ref}</strong> · {Math.ceil(p.seconds_left / 60)} min left</small></div>
        <div className="pay-actions"><button className="button button-small" disabled={busyId === p.booking_id} onClick={() => decide(p, "confirm")}>Confirm</button><button className="button button-small button-danger" disabled={busyId === p.booking_id} onClick={() => decide(p, "reject")}>Reject</button></div>
      </article>)}
      {!payments.length && !error && <p className="muted">No transfers are waiting.</p>}
    </section>
  );
}
