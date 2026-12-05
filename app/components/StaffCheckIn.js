"use client";

import { useState } from "react";

export default function StaffCheckIn() {
  const [reference, setReference] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError(""); setResult(null);
    const response = await fetch("/api/staff/check-in", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reference: reference.trim().toUpperCase() }) });
    const data = await response.json();
    if (!response.ok) setError(data.message || "Ticket could not be checked in.");
    else { setResult(data.booking); setReference(""); }
    setBusy(false);
  }

  return (
    <div className="staff-checkin">
      <p className="eyebrow">ENTRY CONTROL</p><h2>Validate a ticket</h2>
      <p className="muted">Scan the QR with a keyboard scanner or enter its booking reference. A ticket can be checked in once.</p>
      <form className="checkin-form" onSubmit={submit}><label>Booking reference<input autoFocus value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Paste or scan reference" required /></label><button className="button" disabled={busy}>{busy ? "Checking..." : "Check in"}</button></form>
      {error && <div className="notice notice-error">{error}</div>}
      {result && <div className="notice notice-success"><strong>Valid ticket checked in.</strong><span>{result.movie_title} · {result.reference} · {result.seats}</span></div>}
    </div>
  );
}
