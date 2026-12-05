"use client";

import { usePathname } from "next/navigation";

export default function SiteFooter() {
  const pathname = usePathname();
  if (pathname.startsWith("/admin") || pathname.startsWith("/staff")) return null;
  return <footer className="site-footer">ReelSeat Cinema <span>Book a seat. Enjoy the show.</span></footer>;
}
