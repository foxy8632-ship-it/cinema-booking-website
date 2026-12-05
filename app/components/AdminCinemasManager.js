"use client";

import { useEffect, useState } from "react";
import { readApiResponse } from "@/lib/api-response";
import CinemaPhoto from "@/app/components/CinemaPhoto";

const EMPTY = { name: "", city: "", address: "", photo_url: "", auditorium: "Screen 1" };

export default function AdminCinemasManager() {
  const [cinemas, setCinemas] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [editId, setEditId] = useState(null);
  const [failedPhotoUrl, setFailedPhotoUrl] = useState("");
  const photoUrl = form.photo_url.trim();
  const photoPreviewError = failedPhotoUrl === photoUrl;

  async function load() {
    const response = await fetch("/api/admin/cinemas");
    const data = await readApiResponse(response, "Could not load cinemas.");
    setCinemas(data.cinemas);
  }

  useEffect(() => { load().catch((err) => setError(err.message)); }, []);

  async function submit(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    const isEdit = Boolean(editId);
    const currentStatus = cinemas.find((cinema) => String(cinema.id) === String(editId))?.status || "active";
    const payload = isEdit ? { ...form, status: currentStatus } : form;
    try {
      const response = await fetch(isEdit ? `/api/admin/cinemas/${editId}` : "/api/admin/cinemas", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      await readApiResponse(response, "Could not save cinema.");
      setMessage(isEdit ? "Cinema details updated." : "Cinema and first auditorium created.");
      setEditId(null);
      setForm(EMPTY);
      setFailedPhotoUrl("");
      await load();
    } catch (err) { setError(err.message); }
  }

  async function toggleStatus(cinema) {
    const next = cinema.status === "active" ? "inactive" : "active";
    if (next === "inactive" && !window.confirm("Deactivate this cinema? It must have no upcoming showtimes.")) return;
    try {
      const response = await fetch(`/api/admin/cinemas/${cinema.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: cinema.name, city: cinema.city, address: cinema.address, photo_url: cinema.photo_url || "", status: next }),
      });
      await readApiResponse(response, "Could not update cinema.");
      setError("");
      setMessage(`Cinema ${next}.`);
      await load();
    } catch (err) { setError(err.message); }
  }

  async function addScreen(cinema) {
    const name = window.prompt(`New screen name for ${cinema.name}:`);
    if (!name?.trim()) return;
    try {
      const response = await fetch(`/api/admin/cinemas/${cinema.id}/auditoriums`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      await readApiResponse(response, "Could not add screen.");
      setError("");
      setMessage("Screen added.");
      await load();
    } catch (err) { setError(err.message); }
  }

  function edit(cinema) {
    setEditId(cinema.id);
    setForm({ name: cinema.name, city: cinema.city, address: cinema.address || "", photo_url: cinema.photo_url || "", auditorium: "" });
    setFailedPhotoUrl("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelEdit() {
    setEditId(null);
    setForm(EMPTY);
    setFailedPhotoUrl("");
  }

  return <>
    <section className="admin-panel">
      <h2>{editId ? "Edit cinema" : "Add a cinema"}</h2>
      <form className="admin-form" onSubmit={submit}>
        {[["name", "Cinema name"], ["city", "City"], ["address", "Address"], ...(!editId ? [["auditorium", "First screen name"]] : [])].map(([key, label]) => (
          <label key={key}>{label}<input required={key !== "address"} value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} /></label>
        ))}
        <label className="form-full">Cinema photo URL
          <input type="url" inputMode="url" placeholder="https://example.com/images/cinema.jpg" value={form.photo_url} onChange={(event) => { setFailedPhotoUrl(""); setForm({ ...form, photo_url: event.target.value }); }} />
          <span className="field-help">Use a direct image URL. This photo appears on the Cinemas page and beside this cinema's showtimes.</span>
        </label>
        {photoUrl && <div className="cinema-photo-editor form-full"><strong>Photo preview</strong><div className="cinema-photo-preview"><span className="cinema-photo-fallback" aria-hidden="true">◉</span>{!photoPreviewError && <img src={photoUrl} alt="Cinema photo preview" onError={() => setFailedPhotoUrl(photoUrl)} />}</div>{photoPreviewError && <p className="poster-preview-error">Could not load this image. Check that the URL opens the image itself.</p>}</div>}
        <div><button className="button">{editId ? "Save changes" : "Create cinema"}</button>{editId && <button type="button" className="button button-quiet admin-cancel" onClick={cancelEdit}>Cancel</button>}</div>
      </form>
      {error && <div className="notice notice-error">{error}</div>}
      {message && <div className="notice notice-success">{message}</div>}
    </section>
    <section className="admin-panel admin-list-panel">
      <h2>Locations ({cinemas.length})</h2>
      <div className="admin-table-wrap"><table className="admin-table">
        <thead><tr><th>Photo</th><th>Cinema</th><th>Address</th><th>Auditoriums</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{cinemas.map((cinema) => <tr key={cinema.id}>
          <td><CinemaPhoto url={cinema.photo_url} alt="" className="cinema-admin-thumb" /></td>
          <td><strong>{cinema.name}</strong><br />{cinema.city}</td>
          <td>{cinema.address || "—"}</td>
          <td>{cinema.auditoriums.map((auditorium) => auditorium.name).join(", ") || "—"}</td>
          <td>{cinema.status}</td>
          <td className="cinema-actions"><button className="button button-small" onClick={() => edit(cinema)}>Edit</button> {cinema.status === "active" && <button className="button button-small" onClick={() => addScreen(cinema)}>Add screen</button>} <button className="button button-small button-quiet" onClick={() => toggleStatus(cinema)}>{cinema.status === "active" ? "Deactivate" : "Activate"}</button></td>
        </tr>)}</tbody>
      </table></div>
    </section>
  </>;
}
