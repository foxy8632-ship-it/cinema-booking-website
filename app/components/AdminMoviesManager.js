"use client";

import { useEffect, useState } from "react";
import { readApiResponse } from "@/lib/api-response";
import { posterCropStyle } from "@/lib/poster-crop";

const EMPTY = { title: "", description: "", genre: "", language: "", runtime_minutes: "", age_rating: "", poster_url: "", poster_crop_x: 50, poster_crop_y: 50, poster_zoom: 100, trailer_url: "", release_status: "upcoming", status: "draft" };
const FIELDS = [["title", "Title"], ["genre", "Genre"], ["language", "Language"], ["runtime_minutes", "Runtime (minutes)"], ["age_rating", "Age rating"], ["trailer_url", "Trailer URL"]];
const RELEASE_ORDER = { now_showing: 0, upcoming: 1 };

function compareMovieOrder(a, b) {
  return RELEASE_ORDER[a.release_status] - RELEASE_ORDER[b.release_status]
    || Number(a.display_order || 0) - Number(b.display_order || 0)
    || String(b.created_at || "").localeCompare(String(a.created_at || ""))
    || a.title.localeCompare(b.title);
}

export default function AdminMoviesManager() {
  const [movies, setMovies] = useState([]), [form, setForm] = useState(EMPTY), [editId, setEditId] = useState(null), [error, setError] = useState(""), [message, setMessage] = useState("");
  const [deletingId, setDeletingId] = useState(null);
  const [orderingId, setOrderingId] = useState(null);
  const [failedPosterUrl, setFailedPosterUrl] = useState("");
  const posterUrl = form.poster_url.trim();
  const posterPreviewError = failedPosterUrl === posterUrl;
  const orderedMovies = [...movies].sort(compareMovieOrder);
  const moviePosition = new Map();
  const movieGroupSize = { now_showing: 0, upcoming: 0 };
  for (const movie of orderedMovies) {
    if (movie.status !== "published") continue;
    moviePosition.set(String(movie.id), movieGroupSize[movie.release_status]);
    movieGroupSize[movie.release_status] += 1;
  }
  async function load() { const r = await fetch("/api/admin/movies"); const d = await r.json(); if (!r.ok) throw new Error(d.message); setMovies(d.movies); }
  useEffect(() => { load().catch((e) => setError(e.message)); }, []);
  async function save(event) {
    event.preventDefault(); setError(""); setMessage("");
    const r = await fetch(editId ? `/api/admin/movies/${editId}` : "/api/admin/movies", { method: editId ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    const d = await r.json(); if (!r.ok) { setError(d.message || "Could not save movie."); return; }
    setMessage(editId ? "Movie updated." : "Movie added."); setForm(EMPTY); setEditId(null); await load();
  }
  async function remove(movie) {
    if (!window.confirm(`Permanently delete “${movie.title}”? This also deletes its showtimes, bookings/tickets, payment records and reviews. This cannot be undone.`)) return;
    setError(""); setMessage("");
    setDeletingId(movie.id);
    try {
      const response = await fetch(`/api/admin/movies/${movie.id}`, { method: "DELETE" });
      const data = await readApiResponse(response, "Could not delete movie.");
      setMessage(`“${movie.title}” permanently deleted with ${data.deleted.showtimes} showtime(s), ${data.deleted.bookings} booking(s), and ${data.deleted.reviews} review(s).`);
      await load();
    } catch (err) { setError(err.message); }
    finally { setDeletingId(null); }
  }
  async function move(movie, direction) {
    if (movie.status !== "published") return;
    const group = orderedMovies.filter((item) => item.release_status === movie.release_status && item.status === "published");
    const index = group.findIndex((item) => String(item.id) === String(movie.id));
    const target = index + direction;
    if (target < 0 || target >= group.length) return;
    const movieIds = group.map((item) => String(item.id));
    [movieIds[index], movieIds[target]] = [movieIds[target], movieIds[index]];
    setError("");
    setMessage("");
    setOrderingId(movie.id);
    try {
      const response = await fetch("/api/admin/movies/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ releaseStatus: movie.release_status, movieIds }),
      });
      await readApiResponse(response, "Could not save movie order.");
      await load();
      setMessage(`${movie.release_status === "now_showing" ? "Now showing" : "Coming soon"} order updated.`);
    } catch (err) { setError(err.message); }
    finally { setOrderingId(null); }
  }
  function edit(movie) { setEditId(movie.id); setForm(Object.fromEntries(Object.keys(EMPTY).map((k) => [k, (k === "description" ? movie.synopsis : movie[k]) ?? ""]))); window.scrollTo({ top: 0, behavior: "smooth" }); }
  return <>
    <section className="admin-panel"><h2>{editId ? "Edit movie" : "Add a movie"}</h2><form className="admin-form" onSubmit={save}>
      {FIELDS.map(([key, label]) => <label key={key}>{label}<input required={key === "title"} type={key === "runtime_minutes" ? "number" : "text"} min={key === "runtime_minutes" ? 1 : undefined} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></label>)}
      <label className="form-full">Description<textarea rows={4} maxLength={5000} placeholder="Write the movie description shown on the movie details page." value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
      <label className="form-full">Poster image URL<input type="url" inputMode="url" placeholder="https://example.com/images/movie-poster.jpg" value={form.poster_url} onChange={(e) => { setFailedPosterUrl(""); setForm({ ...form, poster_url: e.target.value, poster_crop_x: 50, poster_crop_y: 50, poster_zoom: 100 }); }} /><span className="field-help">Use a direct image URL that opens the image itself, not a page containing the image.</span></label>
      {posterUrl && <div className="poster-preview form-full"><strong>Customize poster crop</strong>{posterPreviewError ? <p className="poster-preview-error">Could not load this image. Check the URL and make sure the image host allows direct display.</p> : <div className="poster-crop-layout"><div className="poster-crop-frame"><img src={posterUrl} alt="Poster crop preview" style={posterCropStyle(form)} onError={() => setFailedPosterUrl(posterUrl)} /></div><div className="poster-crop-controls">
        <label>Horizontal position <output>{form.poster_crop_x}%</output><input type="range" min="0" max="100" value={form.poster_crop_x} onChange={(e) => setForm({ ...form, poster_crop_x: Number(e.target.value) })} /></label>
        <label>Vertical position <output>{form.poster_crop_y}%</output><input type="range" min="0" max="100" value={form.poster_crop_y} onChange={(e) => setForm({ ...form, poster_crop_y: Number(e.target.value) })} /></label>
        <label>Zoom <output>{form.poster_zoom}%</output><input type="range" min="100" max="200" step="5" value={form.poster_zoom} onChange={(e) => setForm({ ...form, poster_zoom: Number(e.target.value) })} /></label>
        <button type="button" className="button button-small button-quiet" onClick={() => setForm({ ...form, poster_crop_x: 50, poster_crop_y: 50, poster_zoom: 100 })}>Reset crop</button>
      </div></div>}<span>{posterPreviewError ? "Image not available" : "Adjust the framing here. The saved crop is used on the movie cards and details page."}</span></div>}
      <label>Release category<select value={form.release_status} onChange={(e) => setForm({ ...form, release_status: e.target.value })}><option value="now_showing">Now showing</option><option value="upcoming">Coming soon</option></select></label>
      <label>Catalog visibility<select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option value="draft">Draft</option><option value="published">Published</option><option value="archived">Archived</option></select></label>
      <div className="form-full"><button className="button">{editId ? "Save changes" : "Add movie"}</button>{editId && <button type="button" className="button button-quiet admin-cancel" onClick={() => { setEditId(null); setForm(EMPTY); }}>Cancel edit</button>}</div>
    </form>{error && <div className="notice notice-error">{error}</div>}{message && <div className="notice notice-success">{message}</div>}</section>
    <section className="admin-panel admin-list-panel"><h2>Catalog ({movies.length})</h2><p className="admin-note">Use ↑ and ↓ to arrange the public order. Now Showing and Coming Soon are ordered separately. Publish a movie before arranging it.</p><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Movie</th><th>Release</th><th>Visibility</th><th>Order</th><th>Action</th></tr></thead><tbody>{orderedMovies.map((m) => { const position = moviePosition.get(String(m.id)); return <tr key={m.id}><td><strong>{m.title}</strong><br /><small>{m.genre} · {m.language}</small></td><td>{m.release_status.replaceAll("_", " ")}</td><td>{m.status}</td><td>{m.status === "published" ? <div className="movie-order-controls"><span>#{position + 1}</span><button type="button" className="button button-small button-quiet" aria-label={`Move ${m.title} up`} title="Move up" disabled={orderingId !== null || position === 0} onClick={() => move(m, -1)}>↑</button><button type="button" className="button button-small button-quiet" aria-label={`Move ${m.title} down`} title="Move down" disabled={orderingId !== null || position === movieGroupSize[m.release_status] - 1} onClick={() => move(m, 1)}>↓</button></div> : <span className="muted">Publish to arrange</span>}</td><td className="movie-actions"><button className="button button-small" onClick={() => edit(m)}>Edit</button><button className="button button-small button-danger" disabled={deletingId === m.id || orderingId !== null} onClick={() => remove(m)}>{deletingId === m.id ? "Deleting…" : "Delete"}</button></td></tr>; })}</tbody></table>{!movies.length && <p className="muted">No movies yet. Add a title above.</p>}</div></section>
  </>;
}
