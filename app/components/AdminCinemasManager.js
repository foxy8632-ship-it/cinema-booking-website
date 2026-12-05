"use client";

import { useEffect, useState } from "react";
import { readApiResponse } from "@/lib/api-response";
import CinemaPhoto from "@/app/components/CinemaPhoto";
import { SCREEN_PRESETS } from "@/lib/screen-presets";

const EMPTY = { name: "", city: "", address: "", photo_url: "", auditorium: "Screen 1" };

export default function AdminCinemasManager() {
  const [cinemas, setCinemas] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [editId, setEditId] = useState(null);
  const [screenDrafts, setScreenDrafts] = useState([]);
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
    const removingScreens = isEdit && screenDrafts.some((screen) => screen.id && screen.remove);
    if (removingScreens && !window.confirm("Remove the selected screen(s)? Screens with past bookings will be kept inactive for records, and upcoming showtimes must be cancelled first.")) return;
    const payload = isEdit
      ? { ...form, status: currentStatus, auditoriums: screenDrafts.map(({ id, name, screen_type, status, remove }) => ({ id, name, screen_type, status, remove })) }
      : form;
    try {
      const response = await fetch(isEdit ? `/api/admin/cinemas/${editId}` : "/api/admin/cinemas", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      await readApiResponse(response, "Could not save cinema.");
      setMessage(isEdit ? "Cinema and screen changes saved." : "Cinema and first auditorium created.");
      setEditId(null);
      setForm(EMPTY);
      setScreenDrafts([]);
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

  function addScreenDraft() {
    if (screenDrafts.length >= 100) {
      setError("A cinema can have at most 100 screens.");
      return;
    }
    setScreenDrafts((current) => [...current, {
      localKey: crypto.randomUUID(), id: null, name: "", screen_type: "custom", status: "active", remove: false,
    }]);
    setError("");
  }

  function updateScreenDraft(localKey, updates) {
    setScreenDrafts((current) => current.map((screen) => screen.localKey === localKey ? { ...screen, ...updates } : screen));
  }

  function removeOrRestoreScreen(screen) {
    if (screen.id === null) {
      setScreenDrafts((current) => current.filter((item) => item.localKey !== screen.localKey));
      setError("");
      return;
    }
    const activeCount = screenDrafts.filter((item) => item.status === "active").length;
    if (screen.status === "active" && activeCount <= 1) {
      setError("Keep at least one active screen. Add another screen before removing this one.");
      return;
    }
    setScreenDrafts((current) => current.map((item) => item.localKey === screen.localKey
      ? { ...item, status: item.status === "active" ? "inactive" : "active", remove: item.status === "active" }
      : item));
    setError("");
  }

  function edit(cinema) {
    setEditId(cinema.id);
    setForm({ name: cinema.name, city: cinema.city, address: cinema.address || "", photo_url: cinema.photo_url || "", auditorium: "" });
    setScreenDrafts((cinema.auditoriums || []).map((screen) => ({
      localKey: `screen-${screen.id}`,
      id: screen.id,
      name: screen.name,
      screen_type: screen.screen_type || "custom",
      status: screen.status || "active",
      remove: false,
    })));
    setError("");
    setMessage("");
    setFailedPhotoUrl("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelEdit() {
    setEditId(null);
    setForm(EMPTY);
    setScreenDrafts([]);
    setFailedPhotoUrl("");
  }

  return <>
    <section className="admin-panel">
      <h2>{editId ? "Edit cinema" : "Add a cinema"}</h2>
      <form className="admin-form" onSubmit={submit}>
        {[["name", "Cinema name"], ["city", "City"], ["address", "Address"], ...(!editId ? [["auditorium", "First screen name"]] : [])].map(([key, label]) => (
          <label key={key}>{label}<input required={key !== "address"} value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} /></label>
        ))}
        {editId && <section className="cinema-screen-editor form-full" aria-labelledby="cinema-screen-editor-title">
          <div className="cinema-screen-editor-heading">
            <strong id="cinema-screen-editor-title">Screens ({screenDrafts.filter((screen) => screen.status === "active").length} active)</strong>
            <div className="cinema-screen-editor-actions"><button type="button" className="button button-small" onClick={addScreenDraft}>Add screen</button></div>
          </div>
          <span className="field-help">Add several screens, edit their names and types, or remove screens that are no longer used.</span>
          <div className="cinema-screen-list">
            {screenDrafts.map((screen) => {
              const isActive = screen.status === "active";
              const isNew = screen.id === null;
              return <div className={`cinema-screen-row ${isActive ? "" : "is-inactive"}`} key={screen.localKey}>
                <label>Screen name<input required={isActive} disabled={!isActive} maxLength={100} value={screen.name} onChange={(event) => updateScreenDraft(screen.localKey, { name: event.target.value })} /></label>
                <label>Screen type<select disabled={!isActive} value={screen.screen_type} onChange={(event) => updateScreenDraft(screen.localKey, { screen_type: event.target.value })}>{SCREEN_PRESETS.map((preset) => <option key={preset.id} value={preset.id}>{preset.label}</option>)}</select></label>
                <span className="cinema-screen-status">{isNew ? "New screen" : isActive ? "Active" : "Inactive"}</span>
                <button type="button" className={`button button-small ${isActive ? "button-quiet" : ""}`} onClick={() => removeOrRestoreScreen(screen)}>{isNew ? "Remove" : isActive ? "Remove" : "Restore"}</button>
                {!isNew && !isActive && <span className="cinema-screen-summary">Past showtimes, if any, stay in the records. Restore this screen to use it again.</span>}
              </div>;
            })}
          </div>
          <span className="field-help">Screens with upcoming showtimes cannot be removed. Cancel those showtimes first.</span>
        </section>}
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
        <thead><tr><th>Photo</th><th>Cinema</th><th>Address</th><th>Screens</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{cinemas.map((cinema) => <tr key={cinema.id}>
          <td><CinemaPhoto url={cinema.photo_url} alt="" className="cinema-admin-thumb" /></td>
          <td><strong>{cinema.name}</strong><br />{cinema.city}</td>
          <td>{cinema.address || "—"}</td>
          <td>{cinema.auditoriums.map((screen) => `${screen.name}${screen.status === "inactive" ? " (inactive)" : ""}`).join(", ") || "—"}</td>
          <td>{cinema.status}</td>
          <td className="cinema-actions"><button className="button button-small" onClick={() => edit(cinema)}>Edit cinema &amp; screens</button> <button className="button button-small button-quiet" onClick={() => toggleStatus(cinema)}>{cinema.status === "active" ? "Deactivate" : "Activate"}</button></td>
        </tr>)}</tbody>
      </table></div>
    </section>
  </>;
}

