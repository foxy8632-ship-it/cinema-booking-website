import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SignJWT, jwtVerify } from "jose";
import { pool } from "@/lib/db";
import { can } from "@/lib/rbac";

export const AUTH_COOKIE = "cinema_session";

function secretBytes() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET must be set to a random value of at least 32 characters.");
  }
  return new TextEncoder().encode(secret);
}

export async function signToken(user) {
  return new SignJWT({ role: user.role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(user.id))
    .setIssuedAt()
    .setExpirationTime("8h")
    .sign(secretBytes());
}

export async function verifyToken(token) {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretBytes());
    return payload;
  } catch {
    return null;
  }
}

async function findActiveUser(id) {
  const [rows] = await pool.execute(
    `SELECT id, fullname, email, role, status, assigned_cinema_id
     FROM users WHERE id = ? AND status = 'active' LIMIT 1`,
    [id],
  );
  return rows[0] || null;
}

export async function getCurrentUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE)?.value;
  const payload = await verifyToken(token);
  if (!payload?.sub) return null;
  try {
    return await findActiveUser(payload.sub);
  } catch {
    return null;
  }
}

export async function requireUser(request) {
  const payload = await verifyToken(request.cookies.get(AUTH_COOKIE)?.value);
  if (!payload?.sub) {
    return { error: NextResponse.json({ message: "Sign in required." }, { status: 401 }) };
  }
  const user = await findActiveUser(payload.sub);
  if (!user) {
    return { error: NextResponse.json({ message: "Account is unavailable." }, { status: 401 }) };
  }
  return { user };
}

export async function requirePermission(request, permission) {
  const { user, error } = await requireUser(request);
  if (error) return { error };
  if (!can(user.role, permission)) {
    return { error: NextResponse.json({ message: "You do not have permission for this action." }, { status: 403 }) };
  }
  return { user };
}

export function setAuthCookie(response, token) {
  response.cookies.set(AUTH_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 8,
  });
  return response;
}

export function clearAuthCookie(response) {
  response.cookies.set(AUTH_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}
