"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { formatDateTime, formatMoney } from "@/lib/format";
import { getSeatMapGeometry } from "@/lib/seat-layouts";

export default function BookingSelector({ showtimeId }) {
  const router = useRouter();
  const [showtime, setShowtime] = useState(null);
  const [seats, setSeats] = useState([]);
  const [layout, setLayout] = useState(null);
  const [selected, setSelected] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch(`/api/showtimes/${showtimeId}/seats`)
      .then(async (response) => { const data = await response.json(); if (!response.ok) throw new Error(data.message); return data; })
      .then((data) => { setShowtime(data.showtime); setSeats(data.seats); setLayout(data.layout || null); })
      .catch((err) => setError(err.message || "Could not load this seat map."));
  }, [showtimeId]);

  const total = useMemo(() => seats.filter((seat) => selected.includes(seat.id)).reduce((sum, seat) => sum + Number(seat.price), 0), [seats, selected]);
  const rows = useMemo(() => layout?.rows?.length ? layout.rows.map((row) => row.label) : [...new Set(seats.map((seat) => seat.row_label))], [layout, seats]);
  const geometry = useMemo(() => getSeatMapGeometry(layout), [layout]);
  const rowGeometry = useMemo(() => new Map(geometry.rows.map((row) => [row.label, row])), [geometry]);
  const columnCount = useMemo(() => Math.max(1, ...geometry.rows.map((row) => row.columnCount), ...seats.map((seat) => Number(seat.layout_column || seat.seat_number))), [geometry, seats]);
  const screen = layout?.screen || { width: 78, distance: 34, alignment: "center" };
  const screenAlign = screen.alignment === "left" ? "start" : screen.alignment === "right" ? "end" : "center";

  function toggleSeat(seat) {
    if (seat.display_status !== "available") return;
    setSelected((current) => current.includes(seat.id) ? current.filter((id) => id !== seat.id) : current.length < 8 ? [...current, seat.id] : current);
  }

  async function continueToCheckout() {
    setBusy(true);
    setError("");
    const response = await fetch("/api/bookings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ showtimeId: Number(showtimeId), seatIds: selected }) });
    const data = await response.json();
    if (!response.ok) { setError(data.message || "Those seats are no longer available. Refresh and choose again."); setBusy(false); return; }
    router.push(`/checkout/${data.booking.id}`);
  }

  if (error && !showtime) return <div className="page-wrap"><div className="notice notice-error">{error}</div><Link className="text-link" href="/movies">Browse movies</Link></div>;
  if (!showtime) return <div className="page-wrap"><p className="muted">Loading seats...</p></div>;

  return (
    <div className="page-wrap booking-page">
      <div className="booking-intro"><div><p className="eyebrow">SELECT YOUR SEATS</p><h1>{showtime.movie_title}</h1><p className="muted">{showtime.cinema_name} · {showtime.auditorium_name} · {formatDateTime(showtime.start_at)}</p></div><Link className="text-link" href={`/movies/${showtime.movie_id}`}>Change showtime</Link></div>
      <div className="booking-grid">
        <section className="seat-map-panel">
          <div className="seat-map-scroll"><div className="seat-map-content">
          <div className="screen-label" style={{ width: `${screen.width}%`, justifySelf: screenAlign, margin: 0, marginBottom: `${screen.distance}px` }}><span>SCREEN</span></div>
          <div className="seat-map">
            {rows.map((row) => { const rowColumns = rowGeometry.get(row)?.columnCount || columnCount; return <div className="seat-row" key={row} style={{ "--seat-columns": rowColumns, marginBottom: `${(rowGeometry.get(row)?.spacingAfter || 0) * 36}px` }}><span className="row-label" style={{ gridColumn: 1 }}>{row}</span>{seats.filter((seat) => seat.row_label === row).map((seat) => {
              const isSelected = selected.includes(seat.id);
              const cls = seat.display_status === "booked" ? "seat booked" : seat.display_status === "held" ? "seat held" : isSelected ? "seat selected" : "seat";
              return <button key={seat.id} style={{ gridColumn: Number(seat.layout_column || seat.seat_number) + 1, "--seat-color": seat.category_color || "#58616f" }} className={cls} title={`${row}${seat.seat_number} · ${seat.category} · ${formatMoney(seat.price)}`} aria-label={`${row}${seat.seat_number} ${seat.display_status}`} onClick={() => toggleSeat(seat)} disabled={seat.display_status !== "available"}>{seat.seat_number}</button>;
            })}<span className="row-label" style={{ gridColumn: rowColumns + 2 }}>{row}</span></div>; })}
          </div></div></div>
          <div className="seat-legend"><span><i className="legend-dot available" />Available</span><span><i className="legend-dot selected" />Selected</span><span><i className="legend-dot unavailable" />Unavailable</span></div>
        </section>
        <aside className="booking-summary"><p className="eyebrow">YOUR ORDER</p><h2>{selected.length} seat{selected.length === 1 ? "" : "s"}</h2><div className="selected-seat-list">{selected.length ? seats.filter((seat) => selected.includes(seat.id)).map((seat) => <div key={seat.id}><span>{seat.row_label}{seat.seat_number} · {seat.category}</span><strong>{formatMoney(seat.price)}</strong></div>) : <p className="muted">Choose up to 8 seats.</p>}</div><div className="summary-total"><span>Total</span><strong>{formatMoney(total)}</strong></div>{error && <div className="notice notice-error">{error}</div>}<button className="button button-wide" disabled={!selected.length || busy} onClick={continueToCheckout}>{busy ? "Holding seats..." : "Continue to checkout"}</button><p className="fine-print">Seats are held for 10 minutes after checkout starts.</p></aside>
      </div>
    </div>
  );
}


