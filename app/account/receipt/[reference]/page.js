import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { pool } from "@/lib/db";
import { formatDateTime, formatMoney } from "@/lib/format";
import PrintButton from "@/app/components/PrintButton";
import TicketQrServer from "@/app/components/TicketQr";

export const metadata = { title: "Receipt · ReelSeat" };

export default async function ReceiptPage({ params }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { reference } = await params;
  const [rows] = await pool.execute(`SELECT b.id, b.reference, b.user_id, b.status, b.total_amount, b.promo_code, b.discount_amount, b.created_at,
      s.start_at, s.cinema_id, m.title AS movie_title, c.name AS cinema_name, c.address AS cinema_address, a.name AS auditorium_name,
      u.fullname AS customer_name, p.provider, p.status AS payment_status, p.transaction_ref, p.paid_at
    FROM bookings b JOIN showtimes s ON s.id = b.showtime_id JOIN movies m ON m.id = s.movie_id JOIN cinemas c ON c.id = s.cinema_id
    JOIN auditoriums a ON a.id = s.auditorium_id JOIN users u ON u.id = b.user_id LEFT JOIN payments p ON p.booking_id = b.id
    WHERE b.reference = ? LIMIT 1`, [String(reference).toUpperCase().slice(0, 20)]);
  const b = rows[0];
  const allowed = b && (String(b.user_id) === String(user.id) || user.role === "admin" || (user.role === "cinema_staff" && String(user.assigned_cinema_id) === String(b.cinema_id)));
  if (!allowed || !["paid", "checked_in", "cancelled"].includes(b.status) || !b.payment_status) notFound();
  const [seats] = await pool.execute(`SELECT ss.row_label, ss.seat_number, ss.category, bs.price_snapshot AS price FROM booking_seats bs
    JOIN showtime_seats ss ON ss.id = bs.seat_id WHERE bs.booking_id = ? ORDER BY ss.row_label, ss.seat_number`, [b.id]);
  const subtotal = seats.reduce((sum, seat) => sum + Number(seat.price), 0);
  return <div className="page-wrap receipt-page">
    <article className="receipt">
      <header><div><p className="eyebrow">RECEIPT</p><h1>ReelSeat</h1></div><div className="receipt-ref"><strong>{b.reference}</strong><small>Issued {formatDateTime(b.paid_at || b.created_at)}</small></div></header>
      <dl>
        <div><dt>Customer</dt><dd>{b.customer_name}</dd></div>
        <div><dt>Movie</dt><dd>{b.movie_title}</dd></div>
        <div><dt>Cinema</dt><dd>{b.cinema_name} · {b.auditorium_name}{b.cinema_address ? <><br /><small>{b.cinema_address}</small></> : null}</dd></div>
        <div><dt>Showtime</dt><dd>{formatDateTime(b.start_at)}</dd></div>
        <div><dt>Payment</dt><dd>{String(b.provider || "").replace("_", " ")} · {b.payment_status.replace("_", " ")}{b.transaction_ref ? <><br /><small>{b.transaction_ref}</small></> : null}</dd></div>
      </dl>
      <table><thead><tr><th>Seat</th><th>Category</th><th>Price</th></tr></thead><tbody>{seats.map((s) => <tr key={`${s.row_label}${s.seat_number}`}><td>{s.row_label}{s.seat_number}</td><td>{s.category}</td><td>{formatMoney(s.price)}</td></tr>)}</tbody></table>
      <div className="receipt-total">
        {Number(b.discount_amount) > 0 && <><div><span>Subtotal</span><span>{formatMoney(subtotal)}</span></div><div><span>Promo {b.promo_code}</span><span>− {formatMoney(b.discount_amount)}</span></div></>}
        <div><strong>Total paid</strong><strong>{formatMoney(b.total_amount)}</strong></div>
      </div>
      {b.status === "paid" && <div className="receipt-qr"><TicketQrServer reference={b.reference} /></div>}
      {b.status === "cancelled" && <p className="muted">This booking was cancelled; any refund follows the Admin decision.</p>}
    </article>
    <div className="no-print receipt-actions"><PrintButton /><Link className="text-link" href={user.role === "customer" ? "/account/tickets" : "/"}>Back</Link></div>
  </div>;
}
