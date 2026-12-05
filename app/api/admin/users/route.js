import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { pool } from "@/lib/db";

export async function GET(request) {
  const { user, error } = await requirePermission(request, "*");
  if (error) return error;
  const [[users], [cinemas]] = await Promise.all([
    pool.execute(`SELECT u.id, u.fullname, u.email, u.role, u.status, u.assigned_cinema_id, u.created_at, c.name AS cinema_name
      FROM users u LEFT JOIN cinemas c ON c.id = u.assigned_cinema_id ORDER BY u.created_at DESC LIMIT 250`),
    pool.execute("SELECT id, name, city FROM cinemas WHERE status = 'active' ORDER BY city, name"),
  ]);
  return NextResponse.json({ users, cinemas, currentUserId: user.id });
}
