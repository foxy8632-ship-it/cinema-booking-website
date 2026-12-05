import { NextResponse } from "next/server";

// This is an early redirect only. Route handlers and server layouts still verify the user and role.
export function proxy(request) {
  const path = request.nextUrl.pathname;
  const protectedPath = ["/admin", "/staff", "/account", "/book", "/checkout"].some((root) => path === root || path.startsWith(`${root}/`));
  if (protectedPath && !request.cookies.has("cinema_session")) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", path);
    return NextResponse.redirect(login);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/admin/:path*", "/staff/:path*", "/account/:path*", "/book/:path*", "/checkout/:path*"] };
