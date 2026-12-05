import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import SignOutButton from "@/app/components/SignOutButton";

export default async function AdminLayout({ children }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=%2Fadmin");
  if (user.role !== "admin") redirect(user.role === "cinema_staff" ? "/staff" : "/account/tickets");
  return (
    <div className="admin-layout">
      <aside className="admin-sidebar"><div className="admin-brand">REELSEAT <span>CONTROL PANEL</span></div><div className="admin-user"><span className="admin-avatar">{user.fullname.slice(0, 1).toUpperCase()}</span><div><strong>{user.fullname}</strong><small>Administrator</small></div></div><nav><Link href="/admin">Dashboard</Link><Link href="/admin/cinemas">Cinemas</Link><Link href="/admin/seats">Seat layouts</Link><Link href="/admin/movies">Movies</Link><Link href="/admin/showtimes">Showtimes</Link><Link href="/admin/bookings">Bookings</Link><Link href="/admin/promos">Promo codes</Link><Link href="/admin/users">Users and roles</Link><Link href="/account/password">Update password</Link></nav><Link className="admin-back" href="/">← Public site</Link></aside>
      <section className="admin-content"><div className="admin-topbar"><span>ReelSeat / Administration</span><div className="admin-top-actions"><span className="admin-role-pill">Admin</span><SignOutButton /></div></div>{children}</section>
    </div>
  );
}

