import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";

export default async function AccountLayout({ children }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=%2Faccount%2Ftickets");
  return children;
}
