"use client";

import { useEffect, useMemo, useState } from "react";
import { formatDateTime, formatMoney } from "@/lib/format";
import StaffCheckIn from "@/app/components/StaffCheckIn";
import PaymentVerifier from "@/app/components/PaymentVerifier";
import TicketQr from "@/app/components/TicketQr";
import { getSeatMapGeometry } from "@/lib/seat-layouts";

export default function StaffWorkspace() {
  const [showtimes, setShowtimes] = useState([]), [summary, setSummary] = useState(null), [showtimeId, setShowtimeId] = useState(""), [seats, setSeats] = useState([]), [seatLayout, setSeatLayout] = useState(null), [selected, setSelected] = useState([]), [email, setEmail] = useState(""), [method, setMethod] = useState("cash"), [promo, setPromo] = useState(""), [cash, setCash] = useState(""), [error, setError] = useState(""), [message, setMessage] = useState(""), [reference, setReference] = useState(""), [loading, setLoading] = useState(true);
  async function loadShows() { const r = await fetch("/api/staff/showtimes"); const d = await r.json(); if (!r.ok) throw new Error(d.message); setShowtimes(d.showtimes); }
  async function loadSummary() { const r = await fetch("/api/staff/summary"); const d = await r.json(); if (!r.ok) throw new Error(d.message); setSummary(d.summary); }
  useEffect(() => {
    let active = true;
    Promise.resolve()
      .then(() => active ? Promise.all([loadShows(), loadSummary()]) : undefined)
      .catch((e) => { if (active) setError(e.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!showtimeId) return undefined;
    let active = true;
    Promise.resolve()
      .then(async () => {
        const response = await fetch(`/api/showtimes/${showtimeId}/seats`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.message);
        if (active) {
          setSeats(data.seats);
          setSeatLayout(data.layout || null);
        }
      })
      .catch((e) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [showtimeId]);
  const rows = useMemo(() => seatLayout?.rows?.length ? seatLayout.rows.map((row) => row.label) : [...new Set(seats.map((seat) => seat.row_label))], [seatLayout, seats]);
  const geometry = useMemo(() => getSeatMapGeometry(seatLayout), [seatLayout]);
  const rowGeometry = useMemo(() => new Map(geometry.rows.map((row) => [row.label, row])), [geometry]);
  const columnCount = useMemo(() => Math.max(1, ...geometry.rows.map((row) => row.columnCount), ...seats.map((seat) => Number(seat.layout_column || seat.seat_number))), [geometry, seats]);
  const screen = seatLayout?.screen || { width: 78, distance: 34, alignment: "center" };
  const screenAlign = screen.alignment === "left" ? "start" : screen.alignment === "right" ? "end" : "center";
  const total = seats.filter((seat) => selected.includes(seat.id)).reduce((sum, seat) => sum + Number(seat.price), 0);
  function toggle(seat) { if (seat.display_status !== "available") return; setSelected((prev) => prev.includes(seat.id) ? prev.filter((id) => id !== seat.id) : prev.length < 8 ? [...prev, seat.id] : prev); }
  async function counterSale(e) { e.preventDefault(); setError(""); setMessage(""); setReference(""); const r = await fetch("/api/staff/counter-bookings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ showtimeId: Number(showtimeId), seatIds: selected, email, paymentMethod: method, promoCode: promo }) }); const d = await r.json(); if (!r.ok) { setError(d.message); return; } setReference(d.booking.reference); setMessage(`Counter booking completed · ${formatMoney(d.booking.total_amount)} (${d.booking.payment_method.replace("_", " ")})${Number(cash) > Number(d.booking.total_amount) && d.booking.payment_method === "cash" ? ` · change ${formatMoney(Number(cash) - Number(d.booking.total_amount))}` : ""}. Give this ticket reference to the customer.`); setSelected([]); setEmail(""); setPromo(""); setCash(""); await Promise.all([loadShows(), loadSummary()]); }
  return <section className="staff-workspace"><p className="eyebrow">SERVICE DESK</p><h1>Counter and check-in</h1><p className="muted">Manage walk-in ticket sales and validate tickets for your assigned cinema.</p>{summary && <div className="staff-shift-summary"><div><span>Counter bookings today</span><strong>{summary.bookings}</strong></div><div><span>Counter payments recorded</span><strong>{formatMoney(summary.amount)}</strong></div>{summary.methods?.map((m) => <div key={m.method}><span>{m.method.replace("_", " ")}</span><strong>{formatMoney(m.amount)}</strong></div>)}</div>}{error && <div className="notice notice-error">{error}</div>}{loading ? <p className="muted">Loading cinema schedule...</p> : <div className="staff-tools"><section className="staff-checkin"><p className="eyebrow">COUNTER SALES</p><h2>Create a booking</h2><label className="staff-field">Showtime<select value={showtimeId} onChange={(e) => { setShowtimeId(e.target.value); setSeats([]); setSeatLayout(null); setSelected([]); setMessage(""); setReference(""); }}><option value="">Select screening</option>{showtimes.map((s) => <option key={s.id} value={s.id}>{s.movie_title} · {formatDateTime(s.start_at)} · {s.available_seats} available</option>)}</select></label>{showtimeId && <><div className="seat-map-scroll"><div className="seat-map-content"><div className="screen-label" style={{ width: `${screen.width}%`, justifySelf: screenAlign, margin: 0, marginBottom: `${screen.distance}px` }}><span>SCREEN</span></div><div className="counter-seat-map">{rows.map((row) => { const rowColumns = rowGeometry.get(row)?.columnCount || columnCount; return <div className="seat-row" key={row} style={{ "--seat-columns": rowColumns, marginBottom: `${(rowGeometry.get(row)?.spacingAfter || 0) * 36}px` }}><span className="row-label" style={{ gridColumn: 1 }}>{row}</span>{seats.filter((s) => s.row_label === row).map((seat) => <button type="button" key={seat.id} style={{ gridColumn: Number(seat.layout_column || seat.seat_number) + 1, "--seat-color": seat.category_color || "#58616f" }} disabled={seat.display_status !== "available"} className={`counter-seat ${selected.includes(seat.id) ? "selected" : ""}`} title={`${seat.category}: ${formatMoney(seat.price)}`} onClick={() => toggle(seat)}>{row}{seat.seat_number}</button>)}<span className="row-label" style={{ gridColumn: rowColumns + 2 }}>{row}</span></div>; })}</div></div></div><form className="counter-form" onSubmit={counterSale}><label>Customer account email (optional for walk-in)<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="customer@example.com" /></label><label>Promo code (optional)<input value={promo} maxLength={30} onChange={(e) => setPromo(e.target.value.toUpperCase())} /></label><label>Payment received by<select value={method} onChange={(e) => setMethod(e.target.value)}><option value="cash">Cash</option><option value="card_terminal">Card terminal</option><option value="promptpay">PromptPay (checked on phone)</option></select></label>{method === "cash" && <label>Cash received (optional, to show change)<input type="number" min="0" value={cash} onChange={(e) => setCash(e.target.value)} />{Number(cash) > total && <small>Change before promo: {formatMoney(Number(cash) - total)}</small>}</label>}<div className="summary-total"><span>{selected.length} seat(s)</span><strong>{formatMoney(total)}</strong></div><button className="button button-wide" disabled={!selected.length}>Complete counter sale</button></form></>}{error && <div className="notice notice-error">{error}</div>}{message && <div className="notice notice-success">{message}{reference && <><strong>Ticket ref: {reference}</strong><TicketQr reference={reference} /></>}</div>}</section><div className="staff-right"><PaymentVerifier /><StaffCheckIn /><section className="staff-checkin"><p className="eyebrow">TODAY&apos;S SCHEDULE</p><h2>Upcoming screenings</h2><div className="staff-show-list">{showtimes.map((s) => <article className="staff-show-item" key={s.id}><strong>{s.movie_title}</strong><span>{s.cinema_name} · {s.auditorium_name}</span><span>{formatDateTime(s.start_at)} · {s.available_seats} seats free</span></article>)}{!showtimes.length && <p className="muted">No upcoming screenings at your assigned cinema.</p>}</div></section></div></div>}</section>;
}



