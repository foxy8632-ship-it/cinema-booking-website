"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatMoney } from "@/lib/format";
import { getSeatMapGeometry, normalizeSeatLayout } from "@/lib/seat-layouts";
import { readApiResponse } from "@/lib/api-response";

const clone = (value) => JSON.parse(JSON.stringify(value));
const maxPosition = (row) => Math.max(0, ...(row?.seats || []).map((seat) => Number(seat.position) || 0));

function nextRowLabel(rows) {
  for (let index = 0; index < 26; index += 1) {
    const label = String.fromCharCode(65 + index);
    if (!rows.some((row) => row.label === label)) return label;
  }
  for (let index = 0; index < 100; index += 1) {
    const label = `R${index + 1}`;
    if (!rows.some((row) => row.label === label)) return label;
  }
  return "";
}

export default function AdminSeatLayoutsManager() {
  const [cinemas, setCinemas] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [layout, setLayout] = useState(null);
  const layoutRef = useRef(null);
  const [initialLayout, setInitialLayout] = useState(null);
  const [screenName, setScreenName] = useState("");
  const [initialScreenName, setInitialScreenName] = useState("");
  const [hasSavedLayout, setHasSavedLayout] = useState(false);
  const [past, setPast] = useState([]);
  const [future, setFuture] = useState([]);
  const [tab, setTab] = useState("rows");
  const [presets, setPresets] = useState([]);
  const [selectedPresetId, setSelectedPresetId] = useState("");
  const [presetNameDraft, setPresetNameDraft] = useState("");
  const [presetSaving, setPresetSaving] = useState(false);
  const [aisleDraft, setAisleDraft] = useState({ afterPosition: 6, width: 1 });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const screens = useMemo(() => cinemas.flatMap((cinema) => (cinema.auditoriums || []).map((screen) => ({ ...screen, cinema_name: cinema.name, city: cinema.city }))), [cinemas]);
  const selectedScreen = screens.find((screen) => String(screen.id) === selectedId);
  const dirty = Boolean(layout && initialLayout && (JSON.stringify(layout) !== JSON.stringify(initialLayout) || screenName !== initialScreenName || !hasSavedLayout || !selectedScreen?.layout?.presetName));
  const categoryMap = useMemo(() => new Map((layout?.categories || []).map((category) => [category.id, category])), [layout]);
  const geometry = useMemo(() => getSeatMapGeometry(layout), [layout]);
  const geometryByRow = useMemo(() => new Map(geometry.rows.map((row) => [row.label, row])), [geometry]);

  function installLayout(value, record = false) {
    const next = value ? normalizeSeatLayout(clone(value)) : null;
    if (record && layoutRef.current) setPast((items) => [...items, clone(layoutRef.current)].slice(-100));
    if (record) setFuture([]);
    layoutRef.current = next;
    setLayout(next);
  }

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      fetch("/api/admin/seat-layouts").then(async (response) => readApiResponse(response, "Could not load the screen seat layouts.")),
      fetch("/api/admin/seat-layout-presets").then(async (response) => readApiResponse(response, "Could not load seat layout presets.")),
    ])
      .then(([screenResult, presetResult]) => {
        if (!active) return;
        if (screenResult.status === "rejected") throw screenResult.reason;
        const data = screenResult.value;
        const items = data.cinemas || [];
        setCinemas(items);
        if (presetResult.status === "fulfilled") {
          const savedPresets = presetResult.value.presets || [];
          setPresets(savedPresets);
          if (savedPresets[0]) { setSelectedPresetId(savedPresets[0].id); setPresetNameDraft(savedPresets[0].name); }
        } else {
          setError(`Screen layouts loaded, but the preset library could not be loaded: ${presetResult.reason.message}`);
        }
        const first = items.flatMap((cinema) => cinema.auditoriums || [])[0];
        if (first) {
          const next = normalizeSeatLayout(first.layout);
          if (!first.layout?.presetName) next.presetName = `${first.name} layout`;
          layoutRef.current = next;
          setSelectedId(String(first.id));
          setLayout(next);
          setInitialLayout(clone(next));
          setScreenName(first.name);
          setInitialScreenName(first.name);
          setHasSavedLayout(first.has_saved_layout);
        }
      })
      .catch((cause) => { if (active) setError(cause.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  function changeLayout(change) {
    const current = layoutRef.current;
    if (!current) return;
    const next = clone(current);
    change(next);
    next.columnCount = Math.max(1, ...next.rows.flatMap((row) => (row.seats || []).map((seat) => Number(seat.position) || 0)));
    installLayout(next, true);
    setMessage("");
    setError("");
  }

  function selectScreen(id) {
    if (String(id) === selectedId) return;
    if (dirty && !window.confirm("Discard your unsaved screen name and seat layout changes?")) return;
    const screen = screens.find((item) => String(item.id) === String(id));
    if (!screen) return;
    const next = normalizeSeatLayout(screen.layout);
    if (!screen.layout?.presetName) next.presetName = `${screen.name} layout`;
    installLayout(next);
    setSelectedId(String(screen.id));
    setInitialLayout(clone(next));
    setScreenName(screen.name);
    setInitialScreenName(screen.name);
    setHasSavedLayout(screen.has_saved_layout);
    setPast([]);
    setFuture([]);
    setAisleDraft({ afterPosition: 6, width: 1 });
    setError("");
    setMessage("");
  }

  function undo() {
    if (!past.length || !layoutRef.current) return;
    const previous = past[past.length - 1];
    setFuture((items) => [...items, clone(layoutRef.current)]);
    setPast((items) => items.slice(0, -1));
    installLayout(previous);
    setMessage(""); setError("");
  }

  function redo() {
    if (!future.length || !layoutRef.current) return;
    const next = future[future.length - 1];
    setPast((items) => [...items, clone(layoutRef.current)]);
    setFuture((items) => items.slice(0, -1));
    installLayout(next);
    setMessage(""); setError("");
  }

  function discardChanges() {
    if (!dirty || !window.confirm("Discard the unsaved screen name and layout preset changes?")) return;
    installLayout(initialLayout);
    setScreenName(initialScreenName);
    setPast([]); setFuture([]); setError(""); setMessage("Unsaved changes discarded.");
  }

  function updatePresetName(value) { changeLayout((next) => { next.presetName = value.slice(0, 80); }); }

  function selectPreset(id) {
    setSelectedPresetId(id);
    const preset = presets.find((item) => item.id === id);
    setPresetNameDraft(preset?.name || "");
  }

  function upsertPreset(preset) {
    setPresets((current) => [...current.filter((item) => item.id !== preset.id), preset].sort((a, b) => a.name.localeCompare(b.name)));
    setSelectedPresetId(preset.id);
    setPresetNameDraft(preset.name);
  }

  async function saveAsPreset(sourceLayout = layout, requestedName = presetNameDraft) {
    const name = requestedName.trim();
    if (!name) { setError("Enter a name for the reusable preset."); return; }
    if (!sourceLayout) return;
    setError(""); setMessage(""); setPresetSaving(true);
    try {
      const response = await fetch("/api/admin/seat-layout-presets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, layout: { ...clone(sourceLayout), presetName: name } }) });
      const data = await readApiResponse(response, "Could not save the seat layout preset.");
      upsertPreset(data.preset);
      setMessage(`“${data.preset.name}” was saved to the shared preset library. It is a copy; screen layouts remain independent.`);
    } catch (cause) { setError(cause.message); }
    finally { setPresetSaving(false); }
  }

  function applySelectedPreset() {
    const preset = presets.find((item) => item.id === selectedPresetId);
    if (!preset) { setError("Choose a reusable preset first."); return; }
    changeLayout((next) => Object.assign(next, clone(preset.layout), { presetName: preset.name }));
    setMessage(`“${preset.name}” was copied into this screen's draft. Save the screen layout to use it for future showtimes.`);
    setTab("rows");
  }

  async function renameSelectedPreset() {
    const preset = presets.find((item) => item.id === selectedPresetId);
    const name = presetNameDraft.trim();
    if (!preset || !name) { setError("Choose a preset and enter its name."); return; }
    setError(""); setMessage(""); setPresetSaving(true);
    try {
      const response = await fetch(`/api/admin/seat-layout-presets/${preset.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
      const data = await readApiResponse(response, "Could not rename the preset.");
      upsertPreset(data.preset);
      setMessage(`Preset renamed to “${data.preset.name}”. Screens that already use it are unchanged.`);
    } catch (cause) { setError(cause.message); }
    finally { setPresetSaving(false); }
  }

  async function duplicateSelectedPreset() {
    const preset = presets.find((item) => item.id === selectedPresetId);
    const name = presetNameDraft.trim();
    if (!preset || !name) { setError("Choose a preset and enter a name for its copy."); return; }
    if (name.toLocaleLowerCase() === preset.name.toLocaleLowerCase()) { setError("Enter a different name for the copy."); return; }
    await saveAsPreset(preset.layout, name);
  }

  async function updateSelectedPreset() {
    const preset = presets.find((item) => item.id === selectedPresetId);
    if (!preset || !layout) { setError("Choose a preset to update."); return; }
    if (!window.confirm(`Replace the shared “${preset.name}” preset with the layout currently shown in the editor? Existing screen layouts will remain unchanged.`)) return;
    setError(""); setMessage(""); setPresetSaving(true);
    try {
      const response = await fetch(`/api/admin/seat-layout-presets/${preset.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ layout: { ...clone(layout), presetName: preset.name } }) });
      const data = await readApiResponse(response, "Could not update the preset.");
      upsertPreset(data.preset);
      setMessage(`Shared preset “${data.preset.name}” was updated. Existing screens remain independent.`);
    } catch (cause) { setError(cause.message); }
    finally { setPresetSaving(false); }
  }

  async function deleteSelectedPreset() {
    const preset = presets.find((item) => item.id === selectedPresetId);
    if (!preset || !window.confirm(`Delete the shared “${preset.name}” preset? Screens already using it will keep their saved copies.`)) return;
    setError(""); setMessage(""); setPresetSaving(true);
    try {
      const response = await fetch(`/api/admin/seat-layout-presets/${preset.id}`, { method: "DELETE" });
      await readApiResponse(response, "Could not delete the preset.");
      const remaining = presets.filter((item) => item.id !== preset.id);
      setPresets(remaining);
      setSelectedPresetId(remaining[0]?.id || "");
      setPresetNameDraft(remaining[0]?.name || "");
      setMessage(`Preset “${preset.name}” was deleted. Screen layouts already copied from it were not changed.`);
    } catch (cause) { setError(cause.message); }
    finally { setPresetSaving(false); }
  }

  function updateScreenName(value) {
    setScreenName(value.slice(0, 100));
    setMessage(""); setError("");
  }

  function addRow() {
    if (layout.rows.length >= 60) { setError("A screen can have up to 60 rows."); return; }
    if (seatsCount >= 1800) { setError("A screen can have up to 1,800 seats."); return; }
    changeLayout((next) => {
      const label = nextRowLabel(next.rows);
      if (label) next.rows.push({ id: `row-${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`, label, leftMargin: 0, rightMargin: 0, spacingAfter: 0, seats: [{ number: 1, position: 1, categoryId: next.categories[0].id }] });
    });
  }

  function duplicateRow(index) {
    if (layout.rows.length >= 60) { setError("A screen can have up to 60 rows."); return; }
    if (seatsCount + layout.rows[index].seats.length > 1800) { setError("A screen can have up to 1,800 seats."); return; }
    if (layout.rows[index].seats.length > 100) { setError("A row can have up to 100 seats."); return; }
    changeLayout((next) => {
      const source = next.rows[index];
      const label = nextRowLabel(next.rows);
      if (!label || !source) return;
      const row = clone(source);
      row.id = `row-${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`;
      row.label = label;
      next.rows.splice(index + 1, 0, row);
    });
  }

  function removeRow(index) {
    if (layout.rows.length <= 1) { setError("A screen must keep at least one row."); return; }
    if (!window.confirm(`Delete row ${layout.rows[index].label} from future showtimes?`)) return;
    changeLayout((next) => next.rows.splice(index, 1));
  }

  function moveRow(index, offset) {
    const target = index + offset;
    if (target < 0 || target >= layout.rows.length) return;
    changeLayout((next) => { const [row] = next.rows.splice(index, 1); next.rows.splice(target, 0, row); });
  }

  function updateRow(index, field, value) {
    changeLayout((next) => {
      const row = next.rows[index];
      if (!row) return;
      if (field === "label") row.label = String(value).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
      else row[field] = Math.max(0, Math.min(field === "spacingAfter" ? 20 : 40, Number(value) || 0));
    });
  }

  function addSeat(rowIndex) {
    const row = layout.rows[rowIndex];
    if (maxPosition(row) >= 120 || row.seats.length >= 100) { setError("A row can use up to 100 seats across grid positions 1 through 120."); return; }
    changeLayout((next) => {
      const current = next.rows[rowIndex];
      current.seats.push({ number: Math.max(0, ...current.seats.map((seat) => Number(seat.number))) + 1, position: maxPosition(current) + 1, categoryId: next.categories[0].id });
    });
  }

  function removeSeat(rowIndex, seatIndex) {
    changeLayout((next) => next.rows[rowIndex].seats.splice(seatIndex, 1));
  }

  function updateSeat(rowIndex, seatIndex, field, value) {
    changeLayout((next) => {
      const row = next.rows[rowIndex], seat = row.seats[seatIndex];
      if (field === "position") {
        const position = Math.max(1, Math.min(120, Number(value) || 1));
        const other = row.seats.findIndex((item, index) => index !== seatIndex && Number(item.position) === position);
        if (other >= 0) row.seats[other].position = Number(seat.position);
        seat.position = position;
      } else if (field === "number") seat.number = Math.max(1, Math.min(999, Number(value) || 1));
      else seat.categoryId = value;
    });
  }

  function addAisle() {
    if (layout.aisles.length >= 30) { setError("A screen can have up to 30 vertical aisles."); return; }
    const afterPosition = Number(aisleDraft.afterPosition), width = Number(aisleDraft.width);
    if (!Number.isSafeInteger(afterPosition) || afterPosition < 0 || afterPosition > 120 || !Number.isSafeInteger(width) || width < 1 || width > 20) { setError("Choose an aisle position from 0 to 120 and a width from 1 to 20 seat spaces."); return; }
    changeLayout((next) => next.aisles.push({ id: `aisle-${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`, afterPosition, width }));
  }

  function updateAisle(id, field, value) {
    changeLayout((next) => {
      const aisle = next.aisles.find((item) => item.id === id);
      if (aisle) aisle[field] = field === "width" ? Math.max(1, Math.min(20, Number(value) || 1)) : Math.max(0, Math.min(120, Number(value) || 0));
    });
  }

  function removeAisle(id) { changeLayout((next) => { next.aisles = next.aisles.filter((aisle) => aisle.id !== id); }); }

  function updateScreen(field, value) {
    changeLayout((next) => {
      if (field === "alignment") next.screen.alignment = value;
      else next.screen[field] = Math.max(field === "width" ? 25 : 0, Math.min(field === "width" ? 200 : 500, Number(value) || 0));
    });
  }

  function addCategory() {
    if (layout.categories.length >= 10) { setError("A screen can have up to 10 seat categories."); return; }
    const id = `category-${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`;
    changeLayout((next) => next.categories.push({ id, name: "New category", price: 300, color: "#7c3aed" }));
    setTab("categories");
  }

  function updateCategory(id, field, value) {
    changeLayout((next) => {
      const item = next.categories.find((category) => category.id === id);
      if (!item) return;
      if (field === "price") item.price = value === "" ? "" : Math.max(0, Math.min(100000000, Number(value)));
      else item[field] = value;
    });
  }

  function deleteCategory(category) {
    if (layout.categories.length <= 1) { setError("Keep at least one seat category."); return; }
    const used = layout.rows.some((row) => row.seats.some((seat) => seat.categoryId === category.id));
    if (used) { setError(`Reassign seats from ${category.name} before deleting the category.`); return; }
    if (!window.confirm(`Delete the unused ${category.name} category?`)) return;
    changeLayout((next) => { next.categories = next.categories.filter((item) => item.id !== category.id); });
  }

  async function save() {
    setError(""); setMessage("");
    if (!layout || !selectedId) return;
    setSaving(true);
    try {
      const response = await fetch("/api/admin/seat-layouts", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ auditoriumId: Number(selectedId), screenName: screenName.trim(), layout }) });
      const data = await readApiResponse(response, "Could not save the seat layout.");
      const next = normalizeSeatLayout(data.layout);
      setScreenName(data.screenName);
      setInitialScreenName(data.screenName);
      installLayout(next);
      setInitialLayout(clone(next));
      setHasSavedLayout(true);
      setPast([]); setFuture([]);
      setCinemas((current) => current.map((cinema) => ({ ...cinema, auditoriums: cinema.auditoriums.map((item) => String(item.id) === selectedId ? { ...item, name: data.screenName, layout: clone(next), has_saved_layout: true } : item) })));
      setMessage("Screen name and its named layout preset were saved. New showtimes use this layout; existing showtimes and bookings retain their original seats.");
    } catch (cause) { setError(cause.message); }
    finally { setSaving(false); }
  }

  const seatsCount = layout?.rows.reduce((sum, row) => sum + row.seats.length, 0) || 0;
  if (loading) return <section className="admin-panel"><p className="muted">Loading seat layouts...</p></section>;

  const screen = layout?.screen || { width: 100, distance: 34, alignment: "center" };
  const screenAlign = screen.alignment === "left" ? "start" : screen.alignment === "right" ? "end" : "center";

  return <>
    <section className="admin-panel seat-layout-toolbar">
      <div><h2>Choose a screen</h2><p className="field-help">Each screen keeps its own name and named seat layout preset. Save changes to use the layout for future showtimes.</p></div>
      <div className="seat-layout-screen-select"><label>Cinema screen<select value={selectedId} onChange={(event) => selectScreen(event.target.value)}>{cinemas.map((cinema) => <optgroup key={cinema.id} label={`${cinema.name} - ${cinema.city}`}>{cinema.auditoriums.map((item) => <option key={item.id} value={item.id}>{item.name} - {item.screen_type_name || item.screen_type}{item.status === "inactive" ? " (inactive)" : ""}</option>)}</optgroup>)}</select></label>
        {selectedScreen && <span className="screen-type-tag">{selectedScreen.cinema_name} · {selectedScreen.screen_type_name || selectedScreen.screen_type} · {seatsCount} seats</span>}
      </div>
      {!screens.length && <p className="muted">Create a cinema screen first in Admin &gt; Cinemas.</p>}
    </section>
    {error && <div className="notice notice-error">{error}</div>}{message && <div className="notice notice-success">{message}</div>}
    {layout && selectedScreen && <section className="admin-panel seat-layout-editor">
      <div className="seat-layout-editor-heading"><div className="seat-layout-title"><p className="eyebrow">SEAT LAYOUT</p><h2>{screenName || selectedScreen.name}</h2><span className="field-help">{hasSavedLayout && selectedScreen.layout?.presetName ? "Saved independently for this screen" : "Name and save this screen's layout preset."}</span></div>
        <div className="seat-layout-name-fields"><label>Screen name<input maxLength={100} value={screenName} onChange={(event) => updateScreenName(event.target.value)} /></label><label>Seat layout preset name<input maxLength={80} value={layout.presetName} onChange={(event) => updatePresetName(event.target.value)} /></label></div>
        <div className="seat-layout-save"><button className="button button-small" disabled={saving || !dirty} onClick={save}>{saving ? "Saving..." : "Save screen layout"}</button></div>
      </div>
      <div className="seat-layout-history"><button className="button button-small button-quiet" type="button" onClick={undo} disabled={!past.length}>Undo</button><button className="button button-small button-quiet" type="button" onClick={redo} disabled={!future.length}>Redo</button>{dirty && <button className="button button-small button-quiet" type="button" onClick={discardChanges}>Discard changes</button>}<span className="field-help">{dirty ? "Draft has unsaved changes" : "All changes preview immediately"}</span></div>
      <div className="seat-editor-tabs" role="tablist" aria-label="Seat layout settings">
        <button type="button" role="tab" aria-selected={tab === "rows"} className={tab === "rows" ? "active" : ""} onClick={() => setTab("rows")}>Seat rows</button>
        <button type="button" role="tab" aria-selected={tab === "space"} className={tab === "space" ? "active" : ""} onClick={() => setTab("space")}>Aisles &amp; screen</button>
        <button type="button" role="tab" aria-selected={tab === "categories"} className={tab === "categories" ? "active" : ""} onClick={() => setTab("categories")}>Seat categories &amp; prices</button>
        <button type="button" role="tab" aria-selected={tab === "presets"} className={tab === "presets" ? "active" : ""} onClick={() => setTab("presets")}>Preset library ({presets.length})</button>
      </div>
      <div className="seat-layout-preview">
        <div className="seat-layout-preview-grid" style={{ "--preview-screen-distance": `${screen.distance}px` }}>
          <div className="screen-label" style={{ width: `${screen.width}%`, justifySelf: screenAlign, margin: 0, marginBottom: `${screen.distance}px` }}><span>SCREEN</span></div>
          {layout.rows.map((row) => {
            const rowGeometry = geometryByRow.get(row.label) || { columnCount: 1, spacingAfter: 0, seats: [] };
            return <div className="seat-layout-preview-row" key={row.id} style={{ "--layout-columns": rowGeometry.columnCount, marginBottom: `${rowGeometry.spacingAfter * 36}px` }}>
              <strong>{row.label}</strong><div className="seat-layout-preview-cells">{rowGeometry.seats.map((seat) => { const category = categoryMap.get(seat.categoryId); return <span title={`${row.label}${seat.number} · ${category?.name || ""} · ${formatMoney(category?.price || 0)}`} key={seat.number} style={{ gridColumn: seat.displayColumn, "--preview-seat-color": category?.color || "#58616f" }}>{seat.number}</span>; })}</div><strong>{row.label}</strong>
            </div>;
          })}
        </div>
      </div>
      {tab === "presets" && <div className="seat-preset-library">
        <div className="seat-row-editor-heading"><div><h3>Shared seat layout presets</h3><p className="field-help">Presets are shared across all cinemas. Applying one copies every row, seat number, margin, aisle, screen setting, category, and price into this screen&apos;s draft.</p></div></div>
        <div className="seat-preset-controls">
          <label>Preset library<select value={selectedPresetId} onChange={(event) => selectPreset(event.target.value)}><option value="">Choose a preset</option>{presets.map((preset) => <option value={preset.id} key={preset.id}>{preset.name} · {preset.layout.rows.reduce((sum, row) => sum + row.seats.length, 0)} seats</option>)}</select></label>
          <label>Preset name<input maxLength={80} value={presetNameDraft} onChange={(event) => setPresetNameDraft(event.target.value)} placeholder="For example, IMAX" /></label>
        </div>
        <div className="seat-preset-actions">
          <button className="button button-small" type="button" onClick={applySelectedPreset} disabled={!selectedPresetId}>Apply to this screen</button>
          <button className="button button-small" type="button" onClick={() => saveAsPreset()} disabled={presetSaving}>{presetSaving ? "Saving..." : "Save current layout as preset"}</button>
          <button className="button button-small button-quiet" type="button" onClick={renameSelectedPreset} disabled={!selectedPresetId || presetSaving}>Rename</button>
          <button className="button button-small button-quiet" type="button" onClick={duplicateSelectedPreset} disabled={!selectedPresetId || presetSaving}>Duplicate</button>
          <button className="button button-small button-quiet" type="button" onClick={updateSelectedPreset} disabled={!selectedPresetId || presetSaving}>Update from editor</button>
          <button className="button button-small button-danger" type="button" onClick={deleteSelectedPreset} disabled={!selectedPresetId || presetSaving}>Delete preset</button>
        </div>
        <p className="field-help seat-preset-note">Screen layouts and library presets are saved separately. Editing this screen will not change the preset; updating a preset will not alter screens that already use it.</p>
      </div>}
      {tab === "rows" && <div className="seat-row-editor">
        <div className="seat-row-editor-heading"><div><h3>Arrange seats by row</h3><p className="field-help">Margins and seat positions are measured in seat spaces. Blank spaces are walkways, never seats.</p></div><button className="button button-small" type="button" onClick={addRow}>Add row</button></div>
        {layout.rows.map((row, rowIndex) => <article className="seat-row-card" key={row.id}>
          <div className="seat-row-card-heading"><label>Row label<input maxLength={4} value={row.label} onChange={(event) => updateRow(rowIndex, "label", event.target.value)} /></label><span>{row.seats.length} seats</span><div><button className="button button-small button-quiet" type="button" disabled={rowIndex === 0} onClick={() => moveRow(rowIndex, -1)} aria-label={`Move row ${row.label} up`}>Up</button><button className="button button-small button-quiet" type="button" disabled={rowIndex === layout.rows.length - 1} onClick={() => moveRow(rowIndex, 1)} aria-label={`Move row ${row.label} down`}>Down</button><button className="button button-small button-quiet" type="button" onClick={() => duplicateRow(rowIndex)}>Duplicate</button><button className="button button-small button-danger" type="button" onClick={() => removeRow(rowIndex)}>Remove row</button></div></div>
          <div className="seat-row-options"><label>Left margin (seat spaces)<input type="number" min="0" max="40" value={row.leftMargin || 0} onChange={(event) => updateRow(rowIndex, "leftMargin", event.target.value)} /></label><label>Right margin (seat spaces)<input type="number" min="0" max="40" value={row.rightMargin || 0} onChange={(event) => updateRow(rowIndex, "rightMargin", event.target.value)} /></label><label>Space after row (row heights)<input type="number" min="0" max="20" value={row.spacingAfter || 0} onChange={(event) => updateRow(rowIndex, "spacingAfter", event.target.value)} /></label></div>
          <div className="seat-row-card-seats">{[...row.seats].sort((a, b) => a.position - b.position).map((seat) => { const seatIndex = row.seats.indexOf(seat); return <div className="seat-layout-seat-card" key={`${row.id}-seat-${seatIndex}`}>
            <div className="seat-layout-seat-card-title"><span style={{ backgroundColor: categoryMap.get(seat.categoryId)?.color || "#58616f" }}></span><strong>{row.label}{seat.number}</strong><button className="icon-button" type="button" onClick={() => removeSeat(rowIndex, seatIndex)} aria-label={`Remove seat ${row.label}${seat.number}`}>Remove</button></div>
            <label>Seat number<input type="number" min="1" max="999" value={seat.number} onChange={(event) => updateSeat(rowIndex, seatIndex, "number", event.target.value)} /></label>
            <label>Grid position<input type="number" min="1" max="120" value={seat.position} onChange={(event) => updateSeat(rowIndex, seatIndex, "position", event.target.value)} /></label>
            <label>Category<select value={seat.categoryId} onChange={(event) => updateSeat(rowIndex, seatIndex, "categoryId", event.target.value)}>{layout.categories.map((category) => <option value={category.id} key={category.id}>{category.name} · {formatMoney(category.price || 0)}</option>)}</select></label>
          </div>; })}</div>
          <div className="seat-row-card-actions"><button className="button button-small button-quiet" type="button" onClick={() => addSeat(rowIndex)}>Add seat</button></div>
        </article>)}
      </div>}
      {tab === "space" && <div className="seat-space-editor">
        <section className="seat-space-section"><div className="seat-row-editor-heading"><div><h3>Vertical aisles</h3><p className="field-help">Aisles add empty seat spaces between columns across every row. Move or resize them without changing seat numbers.</p></div></div>
          <div className="seat-aisle-add"><label>Insert after grid position<input type="number" min="0" max="120" value={aisleDraft.afterPosition} onChange={(event) => setAisleDraft((current) => ({ ...current, afterPosition: event.target.value }))} /></label><label>Width (seat spaces)<input type="number" min="1" max="20" value={aisleDraft.width} onChange={(event) => setAisleDraft((current) => ({ ...current, width: event.target.value }))} /></label><button className="button button-small" type="button" onClick={addAisle}>Add aisle</button></div>
          {layout.aisles.length ? layout.aisles.map((aisle, index) => <article className="seat-aisle-card" key={aisle.id}><strong>Aisle {index + 1}</strong><label>After grid position<input type="number" min="0" max="120" value={aisle.afterPosition} onChange={(event) => updateAisle(aisle.id, "afterPosition", event.target.value)} /></label><label>Width (seat spaces)<input type="number" min="1" max="20" value={aisle.width} onChange={(event) => updateAisle(aisle.id, "width", event.target.value)} /></label><button className="button button-small button-danger" type="button" onClick={() => removeAisle(aisle.id)}>Remove aisle</button></article>) : <p className="muted">No vertical aisles added.</p>}
        </section>
        <section className="seat-space-section"><h3>Cinema screen</h3><p className="field-help">Screen width is independent from the seating grid. Screen changes do not move seats or affect numbering.</p>
          <div className="screen-setting-card"><label>Screen width: {screen.width}%<input type="range" min="25" max="200" value={screen.width} onChange={(event) => updateScreen("width", event.target.value)} /></label><label>Width (%)<input type="number" min="25" max="200" value={screen.width} onChange={(event) => updateScreen("width", event.target.value)} /></label>
            <label>Distance to first row (px)<input type="range" min="0" max="300" value={Math.min(300, screen.distance)} onChange={(event) => updateScreen("distance", event.target.value)} /></label><label>Distance (px)<input type="number" min="0" max="500" value={screen.distance} onChange={(event) => updateScreen("distance", event.target.value)} /></label>
            <label>Horizontal alignment<select value={screen.alignment} onChange={(event) => updateScreen("alignment", event.target.value)}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label>
          </div>
        </section>
      </div>}
      {tab === "categories" && <div className="seat-category-editor">
        <div className="seat-row-editor-heading"><div><h3>Seat categories and prices</h3><p className="field-help">Each category has a customer-facing label, ticket price in THB, and seat color.</p></div><button className="button button-small" type="button" onClick={addCategory} disabled={layout.categories.length >= 10}>Add category</button></div>
        {layout.categories.map((category) => { const used = layout.rows.reduce((sum, row) => sum + row.seats.filter((seat) => seat.categoryId === category.id).length, 0); return <article className="seat-category-card" key={category.id}>
          <label>Category name<input maxLength={40} value={category.name} onChange={(event) => updateCategory(category.id, "name", event.target.value)} /></label><label>Ticket price (THB)<input type="number" min="1" max="99999999" step="1" value={category.price} onChange={(event) => updateCategory(category.id, "price", event.target.value)} /></label><label>Seat color<input type="color" value={category.color} onChange={(event) => updateCategory(category.id, "color", event.target.value)} /></label>
          <span>{used} seats use this category</span><button className="button button-small button-danger" type="button" disabled={used > 0 || layout.categories.length <= 1} title={used > 0 ? "Reassign seats before removing this category" : undefined} onClick={() => deleteCategory(category)}>Delete</button>
        </article>; })}
      </div>}
      <div className="seat-layout-footer"><span className="field-help">{dirty ? "Unsaved changes" : hasSavedLayout ? "Layout saved" : "Default preset not saved yet"} · Existing showtime seats, IDs, prices, bookings, and reservations are preserved.</span><button className="button" disabled={saving || !dirty} onClick={save}>{saving ? "Saving..." : "Save layout"}</button></div>
    </section>}
  </>;
}

