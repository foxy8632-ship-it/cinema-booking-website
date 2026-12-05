"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatMoney } from "@/lib/format";

const CARDS = [["Users", "users"], ["Cinemas", "cinemas"], ["Published movies", "movies"], ["Upcoming bookings", "bookings"]];

export default function AdminDashboard() {
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { fetch("/api/admin/summary").then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d.summary; }).then(setSummary).catch((e) => setError(e.message)); }, []);
  const max = Math.max(1, ...(summary?.daily.map((d) => d.revenue) || [0]));
  return <div className="admin-page">
    <div className="admin-page-heading"><div><p className="eyebrow">OVERVIEW</p><h1>Dashboard</h1></div><span className="muted">Manage your cinema booking website</span></div>
    {error && <div className="notice notice-error">{error}</div>}
    <div className="admin-stat-grid">{CARDS.map(([label, key], index) => <article className={`admin-stat stat-${index}`} key={key}><span>{label}</span><strong>{summary ? summary[key] : "—"}</strong><small>Current records</small></article>)}</div>
    {summary && <div className="admin-report-grid">
      <article className="admin-panel"><h2>Revenue</h2>
        <div className="report-figures"><div><span>Today</span><strong>{formatMoney(summary.revenue_today)}</strong></div><div><span>All time</span><strong>{formatMoney(summary.revenue_total)}</strong></div><div><span>Awaiting payment check</span><strong>{summary.pending_payments}</strong></div></div>
        <div className="bar-chart" role="img" aria-label="Revenue for the last 7 days">{summary.daily.map((d) => <div className="bar-col" key={d.day} title={`${d.day}: ${formatMoney(d.revenue)} · ${d.bookings} bookings`}><div className="bar" style={{ height: `${Math.max(4, (d.revenue / max) * 100)}%` }} /><small>{d.day.slice(5)}</small></div>)}</div>
        {!summary.daily.length && <p className="muted">No paid bookings in the last 7 days.</p>}
      </article>
      <article className="admin-panel"><h2>Top movies</h2>
        {summary.top_movies.map((m) => <div className="report-row" key={m.title}><span>{m.title}<small>{m.bookings} bookings</small></span><strong>{formatMoney(m.revenue)}</strong></div>)}
        {!summary.top_movies.length && <p className="muted">No paid bookings yet.</p>}
        <h2 className="report-sub">By payment method</h2>
        {summary.methods.map((m) => <div className="report-row" key={m.method}><span>{m.method.replace("_", " ")}<small>{m.bookings} bookings</small></span><strong>{formatMoney(m.revenue)}</strong></div>)}
      </article>
    </div>}
    <section className="admin-shortcuts"><h2>Manage your website</h2><div className="shortcut-grid">
      <Link href="/admin/movies"><strong>Movies</strong><span>Publish films, posters and details</span></Link>
      <Link href="/admin/cinemas"><strong>Cinemas</strong><span>Set up locations and screens</span></Link><Link href="/admin/seats"><strong>Seat layouts</strong><span>Arrange screen seats and class pricing</span></Link>
      <Link href="/admin/showtimes"><strong>Showtimes</strong><span>Schedule screenings and seat prices</span></Link>
      <Link href="/admin/bookings"><strong>Bookings and payments</strong><span>Verify PromptPay, refunds, CSV export</span></Link>
      <Link href="/admin/promos"><strong>Promo codes</strong><span>Discounts for customers and counter sales</span></Link>
      <Link href="/admin/users"><strong>Users and roles</strong><span>Assign Customer, Staff or Admin</span></Link>
    </div></section>
  </div>;
}

