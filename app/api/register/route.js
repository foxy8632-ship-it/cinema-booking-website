import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { cleanText, jsonError } from "@/lib/http";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export async function POST(request) {
  if (!rateLimit(`register:${clientIp(request)}`, 6, 60 * 60_000)) return jsonError("Too many sign-ups from this network. Please try again later.", 429);
  const body = await request.json().catch(() => ({}));
  const fullname = cleanText(body.fullname, 120);
  const email = cleanText(body.email, 190).toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";
  if (fullname.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8) {
    return jsonError("Enter a valid name and email, and a password with at least 8 characters.");
  }
  try {
    const hash = await bcrypt.hash(password, 12);
    const [result] = await pool.execute(
      "INSERT INTO users (fullname, email, password_hash, role) VALUES (?, ?, ?, 'customer')",
      [fullname, email, hash],
    );
    return NextResponse.json({ user: { id: result.insertId, fullname, email, role: "customer" } }, { status: 201 });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return jsonError("An account with this email already exists.", 409);
    return jsonError("Could not create the account.", 500);
  }
}
