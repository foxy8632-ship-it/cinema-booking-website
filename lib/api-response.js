"use client";

export async function readApiResponse(response, fallback = "The server returned an invalid response.") {
  const body = await response.text();
  let data;
  try {
    data = body ? JSON.parse(body) : null;
  } catch {
    throw new Error(`${fallback} (HTTP ${response.status}). Check the Next.js terminal for the server error.`);
  }
  if (!data || typeof data !== "object") {
    throw new Error(`${fallback} (HTTP ${response.status}). Check the Next.js terminal for the server error.`);
  }
  if (!response.ok) throw new Error(data.message || `${fallback} (HTTP ${response.status}).`);
  return data;
}
