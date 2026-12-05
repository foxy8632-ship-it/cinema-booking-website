"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export default function SiteHeader() {
  const pathname = usePathname();
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    fetch("/api/me")
      .then((response) => response.ok ? response.json() : null)
      .then((data) => setUser(data?.user || null))
      .catch(() => setUser(null))
      .finally(() => setReady(true));
  }, []);

  async function logout() {
    await fetch("/api/logout", { method: "POST" });
    window.location.assign("/");
  }

  if (pathname.startsWith("/admin") || pathname.startsWith("/staff")) return null;

  return (
    <header className="site-header">
      <div className="nav-shell">
        <Link className="brand" href="/" aria-label="ReelSeat home">
          <span className="brand-mark">R</span><span>reel<span className="brand-accent">seat</span></span>
        </Link>
        <nav className="main-nav" aria-label="Main navigation">
          <Link href="/movies">Movies</Link>
          <Link href="/cinemas">Cinemas</Link>
          {user?.role === "customer" && <Link href="/account/tickets">My Tickets</Link>}
          {user?.role === "cinema_staff" && <Link href="/staff">Staff</Link>}
          {user?.role === "admin" && <Link href="/admin">Admin</Link>}
        </nav>
        <div className="nav-account">
          {ready && user ? (
            <>
              <span className="nav-user">{user.fullname}</span>
              <button className="button button-small button-quiet" onClick={logout}>Sign out</button>
            </>
          ) : ready ? (
            <><Link className="nav-login" href="/login">Sign in</Link><Link className="button button-small" href="/register">Join</Link></>
          ) : <span className="nav-loading">...</span>}
        </div>
      </div>
    </header>
  );
}
