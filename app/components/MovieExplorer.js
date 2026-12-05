"use client";

import { useEffect, useMemo, useState } from "react";
import MovieCard from "@/app/components/MovieCard";
import { readApiResponse } from "@/lib/api-response";

export default function MovieExplorer() {
  const [status, setStatus] = useState("now_showing");
  const [movies, setMovies] = useState([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/movies?status=${status}`)
      .then(async (response) => {
        const data = await readApiResponse(response, "Could not load movies.");
        return data.movies;
      })
      .then(setMovies)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [status, reloadKey]);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return normalized ? movies.filter((movie) => `${movie.title} ${movie.genre} ${movie.language}`.toLowerCase().includes(normalized)) : movies;
  }, [movies, query]);

  return (
    <section className="catalog-section">
      <div className="section-heading">
        <div><p className="eyebrow">PICK YOUR NEXT MOVIE</p><h2>On the big screen</h2></div>
        <label className="search-box"><span aria-hidden="true">⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search movies" /></label>
      </div>
      <div className="tabs" role="tablist" aria-label="Movie release status">
        <button className={status === "now_showing" ? "tab active" : "tab"} onClick={() => setStatus("now_showing")}>Now showing</button>
        <button className={status === "upcoming" ? "tab active" : "tab"} onClick={() => setStatus("upcoming")}>Coming soon</button>
      </div>
      {loading ? <p className="muted">Loading films...</p> : error ? <div className="notice notice-error"><span>{error}</span><button className="button button-small" onClick={() => { setError(""); setReloadKey((key) => key + 1); }}>Try again</button></div> : filtered.length ? (
        <div className="movie-grid">{filtered.map((movie) => <MovieCard key={movie.id} movie={movie} />)}</div>
      ) : <div className="empty-state"><strong>No films in this section yet.</strong><span>Ask an Admin to publish a movie or check back soon.</span></div>}
    </section>
  );
}
