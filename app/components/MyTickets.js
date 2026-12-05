"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import TicketQr from "@/app/components/TicketQr";
import { formatDateTime, formatMoney } from "@/lib/format";

const TABS = ["upcoming", "past", "cancelled"];

export default function MyTickets() {
  const [bookings, setBookings] = useState([]);
  const [tab, setTab] = useState("upcoming");
  const [error, setError] = useState("");
  const [reviewFor, setReviewFor] = useState(null);
  const [review, setReview] = useState({ stars: 5, comment: "" });

  async function load() {
    const response = await fetch("/api/me/bookings");
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Could not load tickets.");
    setBookings(data.bookings);
  }

  useEffect(() => { load().catch((err) => setError(err.message)); }, []);

  const filtered = useMemo(() => bookings.filter((booking) => {
    if (tab === "cancelled") return booking.status === "cancelled" || booking.status === "expired";
    if (tab === "past") return booking.status === "checked_in" || booking.is_past;
    return !["cancelled", "expired", "checked_in"].includes(booking.status) && !booking.is_past;
  }), [bookings, tab]);

  async function cancel(booking) {
    const reason = window.prompt("Why do you need to cancel this booking?");
    if (!reason) return;
    const response = await fetch(`/api/bookings/${booking.id}/cancel`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason }) });
    const data = await response.json();
    if (!response.ok) { setError(data.message || "Could not cancel this booking."); return; }
    await load();
  }

  async function submitReview(event, bookingId) {
    event.preventDefault(); setError("");
    const response = await fetch("/api/reviews", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookingId, ...review }) });
    const data = await response.json();
    if (!response.ok) { setError(data.message || "Could not save review."); return; }
    setReviewFor(null); setReview({ stars: 5, comment: "" }); await load();
  }

  return (
    <section className="tickets-section">
      <div className="section-heading"><div><p className="eyebrow">YOUR CINEMA PLANS</p><h1>My tickets</h1></div><Link className="button button-small" href="/movies">Book a movie</Link></div>
      <div className="ticket-tabs">{TABS.map((name) => <button key={name} className={tab === name ? "ticket-tab active" : "ticket-tab"} onClick={() => setTab(name)}>{name[0].toUpperCase() + name.slice(1)}</button>)}</div>
      {error && <div className="notice notice-error">{error}</div>}
      {filtered.length ? <div className="ticket-list">{filtered.map((booking) => <article className="ticket-card" key={booking.id}>
        <div className="ticket-main"><div className="small-poster">{booking.movie_title?.slice(0, 1)}</div><div><span className={`status-pill status-${booking.status}`}>{booking.status.replaceAll("_", " ")}</span><h2>{booking.movie_title}</h2><p>{booking.cinema_name} · {booking.auditorium_name}</p><p>{formatDateTime(booking.start_at)}</p><p>Seats {booking.seats.map((seat) => `${seat.row_label}${seat.seat_number}`).join(", ")} · {formatMoney(booking.total_amount)}{Number(booking.discount_amount) > 0 && " (promo applied)"}</p>{booking.status === "pending" && booking.payment_status === "verifying" && <p className="muted">Waiting for the cinema to confirm your PromptPay transfer…</p>}</div></div>
        <div className="ticket-actions">{booking.status === "pending" && Number(booking.seconds_left) > 0 && <Link className="button button-small" href={`/checkout/${booking.id}`}>{booking.payment_status === "verifying" ? "View payment" : "Complete payment"}</Link>}{["paid", "checked_in"].includes(booking.status) && <Link className="text-link" href={`/account/receipt/${booking.reference}`}>Receipt</Link>}{booking.status === "paid" && <TicketQr reference={booking.reference} />}{booking.status === "paid" && !booking.is_past && <button className="button button-quiet" onClick={() => cancel(booking)}>Cancel booking</button>}{booking.is_past && !booking.reviewed && <button className="button button-small" onClick={() => setReviewFor(reviewFor === booking.id ? null : booking.id)}>Write review</button>}{booking.reviewed && <span className="review-done">Review submitted</span>}</div>
        {reviewFor === booking.id && <form className="review-form" onSubmit={(e) => submitReview(e, booking.id)}><label>Rating<select value={review.stars} onChange={(e) => setReview({ ...review, stars: Number(e.target.value) })}>{[5, 4, 3, 2, 1].map((n) => <option value={n} key={n}>{n} star{n === 1 ? "" : "s"}</option>)}</select></label><label>Review<textarea maxLength={1200} value={review.comment} onChange={(e) => setReview({ ...review, comment: e.target.value })} placeholder="What did you think of the movie?" /></label><button className="button button-small">Submit review</button></form>}
      </article>)}</div> : <div className="empty-state"><strong>No {tab} tickets yet.</strong><span>Your bookings will appear here.</span></div>}
    </section>
  );
}
