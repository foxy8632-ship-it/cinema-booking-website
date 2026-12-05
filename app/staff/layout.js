import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import SignOutButton from "@/app/components/SignOutButton";

export default async function StaffLayout({ children }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=%2Fstaff");
  if (user.role !== "cinema_staff") redirect(user.role === "admin" ? "/admin" : "/account/tickets");
  return <div className="staff-layout"><aside className="staff-sidebar"><Link className="brand" href="/">REELSEAT</Link><p className="eyebrow">CINEMA STAFF</p><strong>{user.fullname}</strong><span>{user.assigned_cinema_id ? `Assigned cinema #${user.assigned_cinema_id}` : "No cinema assigned"}</span><Link href="/staff">Counter and check-in</Link><Link href="/account/password">Update password</Link><SignOutButton /></aside><section className="staff-content">{children}</section></div>;
}
