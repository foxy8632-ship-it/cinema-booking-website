"use client";

import { useEffect, useState } from "react";
import CinemaPhoto from "@/app/components/CinemaPhoto";

export default function CinemasPage() {
  const [cinemas, setCinemas] = useState([]);
  const [error, setError] = useState("");
  useEffect(() => {
    fetch("/api/cinemas").then(async (response) => { const data = await response.json(); if (!response.ok) throw new Error(data.message); return data.cinemas; })
      .then(setCinemas).catch((err) => setError(err.message));
  }, []);
  return (
    <div className="page-wrap listing-page">
      <div className="section-heading"><div><p className="eyebrow">FIND YOUR SCREEN</p><h1>Cinemas</h1><p className="muted">Choose a cinema and see its scheduled movies.</p></div></div>
      {error && <div className="notice notice-error">{error}</div>}
      {cinemas.length ? <div className="cinema-grid">{cinemas.map((cinema) => <article className="cinema-card" key={cinema.id}>
        <CinemaPhoto url={cinema.photo_url} alt={`${cinema.name} cinema`} className="cinema-card-photo" />
        <div className="cinema-card-content"><h2>{cinema.name}</h2><p>{cinema.address || cinema.city}</p><span>{cinema.city}</span><small>{Number(cinema.upcoming_showtimes)} upcoming showtime(s)</small></div>
      </article>)}</div> : !error && <div className="empty-state"><strong>No cinemas have been added yet.</strong><span>An Admin can add cinema locations from the dashboard.</span></div>}
    </div>
  );
}
