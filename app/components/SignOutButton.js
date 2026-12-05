"use client";

export default function SignOutButton() {
  async function logout() {
    await fetch("/api/logout", { method: "POST" });
    window.location.assign("/");
  }
  return <button className="button button-small button-quiet" onClick={logout}>Sign out</button>;
}
