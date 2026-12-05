import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import MyTickets from "@/app/components/MyTickets";

export default async function TicketsPage() {
  const user = await getCurrentUser();
  if (user?.role !== "customer") redirect(user?.role === "admin" ? "/admin" : "/staff");
  return <div className="page-wrap listing-page"><MyTickets /></div>;
}
