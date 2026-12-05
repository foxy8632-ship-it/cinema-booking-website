"use client";

import { useState } from "react";

export default function ChangePasswordPage() {
  const [form, setForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault(); setMessage(""); setError("");
    if (form.newPassword !== form.confirmPassword) { setError("New password and confirmation do not match."); return; }
    const response = await fetch("/api/me/password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    const data = await response.json();
    if (!response.ok) setError(data.message || "Could not change password.");
    else { setMessage("Password updated."); setForm({ currentPassword: "", newPassword: "", confirmPassword: "" }); }
  }
  return <div className="page-wrap listing-page narrow-page"><p className="eyebrow">ACCOUNT SECURITY</p><h1>Change password</h1><form className="form-stack panel" onSubmit={submit}><label>Current password<input required type="password" value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} /></label><label>New password<input required minLength={8} type="password" value={form.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} /></label><label>Confirm new password<input required minLength={8} type="password" value={form.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} /></label>{error && <div className="notice notice-error">{error}</div>}{message && <div className="notice notice-success">{message}</div>}<button className="button">Save password</button></form></div>;
}
