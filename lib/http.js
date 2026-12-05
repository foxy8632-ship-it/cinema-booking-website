import { NextResponse } from "next/server";

export function jsonError(message, status = 400) {
  return NextResponse.json({ message }, { status });
}

export function cleanText(value, max = 500) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function slugify(value) {
  return cleanText(value, 180).toLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `movie-${Date.now()}`;
}
