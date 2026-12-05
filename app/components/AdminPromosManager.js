"use client";

import { useEffect, useState } from "react";
import { formatDateTime, formatMoney } from "@/lib/format";
import { readApiResponse } from "@/lib/api-response";

const EMPTY = { code: "", discountType: "percent", discountValue: "", minAmount: "", maxUses: "", expiresOn: "" };
const send = (url, method, body) => fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }).then((r) => readApiResponse(r, "Request failed."));

export default function AdminPromosManager() {
  const [promos, setPromos] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function load() { setPromos((await readApiResponse(await fetch("/api/admin/promos"), "Could not load promo codes.")).promos); }
  useEffect(() => { load().catch((err) => setError(err.message)); }, []);

  async function act(task, done) {
    setError(""); setMessage("");
    try { await task(); setMessage(done); await load(); } catch (err) { setError(err.message); }
  }
  const field = (key) => ({ value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value }) });

  return <section className="admin-panel">
    <h2>New promo code</h2>
    <form className="admin-form" onSubmit={(e) => { e.preventDefault(); act(async () => { await send("/api/admin/promos", "POST", form); setForm(EMPTY); }, "Promo code created."); }}>
      <label>Code<input required minLength={3} maxLength={30} placeholder="WELCOME10" {...field("code")} /></label>
      <label>Type<select {...field("discountType")}><option value="percent">Percent off (1–90)</option><option value="fixed">Fixed amount off</option></select></label>
      <label>Value<input required type="number" min="1" step="any" {...field("discountValue")} /></label>
      <label>Minimum order (optional)<input type="number" min="0" step="any" {...field("minAmount")} /></label>
      <label>Max uses (optional)<input type="number" min="1" step="1" {...field("maxUses")} /></label>
      <label>Expires on (optional)<input type="date" {...field("expiresOn")} /></label>
      <button className="button form-full">Create code</button>
    </form>
    {error && <div className="notice notice-error">{error}</div>}
    {message && <div className="notice notice-success">{message}</div>}
    <div className="admin-table-wrap"><table className="admin-table">
      <thead><tr><th>Code</th><th>Discount</th><th>Min order</th><th>Used</th><th>Expires</th><th>Status</th><th /></tr></thead>
      <tbody>{promos.map((p) => <tr key={p.id}>
        <td><strong>{p.code}</strong></td>
        <td>{p.discount_type === "percent" ? `${Number(p.discount_value)}%` : formatMoney(p.discount_value)}</td>
        <td>{Number(p.min_amount) ? formatMoney(p.min_amount) : "—"}</td>
        <td>{p.used_count}{p.max_uses ? ` / ${p.max_uses}` : ""}</td>
        <td>{p.expires_at ? formatDateTime(p.expires_at) : "Never"}</td>
        <td><span className={`admin-status ${p.status === "disabled" ? "admin-status-cancelled" : ""}`}>{p.status}</span></td>
        <td><button className="button button-small" onClick={() => act(() => send(`/api/admin/promos/${p.id}`, "PATCH", { status: p.status === "active" ? "disabled" : "active" }), "Promo status updated.")}>{p.status === "active" ? "Disable" : "Enable"}</button>{" "}
          {p.used_count === 0 && <button className="button button-small button-danger" onClick={() => window.confirm(`Delete ${p.code}?`) && act(() => send(`/api/admin/promos/${p.id}`, "DELETE"), "Promo code deleted.")}>Delete</button>}</td>
      </tr>)}</tbody>
    </table>{!promos.length && <p className="muted">No promo codes yet.</p>}</div>
  </section>;
}
