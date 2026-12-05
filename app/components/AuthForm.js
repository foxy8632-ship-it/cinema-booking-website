"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { readApiResponse } from "@/lib/api-response";

export default function AuthForm({ mode }) {
  const isRegister = mode === "register";
  const router = useRouter();
  const searchParams = useSearchParams();
  const [form, setForm] = useState({ fullname: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch(isRegister ? "/api/register" : "/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await readApiResponse(response, isRegister ? "Could not create your account." : "Could not sign in.");
      if (isRegister) {
        const loginResponse = await fetch("/api/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: form.email, password: form.password }),
        });
        await readApiResponse(loginResponse, "Account created, but automatic sign-in failed. Please sign in.");
      }
      const requestedNext = searchParams.get("next");
      const next = requestedNext?.startsWith("/") && !requestedNext.startsWith("//") ? requestedNext : null;
      router.replace(next || (data.user?.role === "admin" ? "/admin" : data.user?.role === "cinema_staff" ? "/staff" : "/account/tickets"));
      router.refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-layout">
      <div className="auth-promo"><span className="brand-mark large">R</span><p className="eyebrow">YOUR NEXT NIGHT OUT</p><h1>Movie night,<br />made easy.</h1><p>Find a film, pick your seats and keep every ticket in one place.</p></div>
      <div className="auth-panel">
        <p className="eyebrow">{isRegister ? "CREATE AN ACCOUNT" : "WELCOME BACK"}</p>
        <h2>{isRegister ? "Join ReelSeat" : "Sign in"}</h2>
        <p className="muted">{isRegister ? "Your account starts with Customer access." : "Sign in to continue to your cinema account."}</p>
        <form className="form-stack" onSubmit={submit}>
          {isRegister && <label>Full name<input required minLength={2} maxLength={120} value={form.fullname} onChange={(e) => setForm({ ...form, fullname: e.target.value })} /></label>}
          <label>Email<input required type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
          <label>Password<input required type="password" minLength={8} autoComplete={isRegister ? "new-password" : "current-password"} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
          {error && <div className="notice notice-error">{error}</div>}
          <button className="button button-wide" disabled={busy}>{busy ? "Please wait..." : isRegister ? "Create account" : "Sign in"}</button>
        </form>
        <p className="auth-switch">{isRegister ? "Already have an account?" : "New to ReelSeat?"} <Link href={isRegister ? "/login" : "/register"}>{isRegister ? "Sign in" : "Create an account"}</Link></p>
      </div>
    </div>
  );
}
