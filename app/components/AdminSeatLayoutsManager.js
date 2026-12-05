"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatMoney } from "@/lib/format";
import { createDefaultSeatLayout, getSeatMapGeometry, normalizeSeatLayout } from "@/lib/seat-layouts";
import { readApiResponse } from "@/lib/api-response";

const PRESETS = [["4dx", "4DX"], ["gls", "GLS"], ["screen-x", "Screen X"], ["led", "LED"], ["dolby-atmos", "Dolby Atmos"], ["vip-cinema", "VIP Cinema"], ["imax", "IMAX"], ["custom", "Normal screen"]];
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
  const [hasSavedLayout, setHasSavedLayout] = useState(false);
  const [past, setPast] = useState([]);
  const [future, setFuture] = useState([]);
  const [tab, setTab] = useState("rows");
  const [presetId, setPresetId] = useState("");
  const [aisleDraft, setAisleDraft] = useState({ afterPosition: 6, width: 1 });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const dirty = Boolean(layout && initialLayout && JSON.stringify(layout) !== JSON.stringify(initialLayout));
  const screens = useMemo(() => cinemas.flatMap((cinema) => (cinema.auditoriums || []).map((screen) => ({ ...screen, cinema_name: cinema.name, city: cinema.city }))), [cinemas]);
  const selectedScreen = screens.find((screen) => String(screen.id) === selectedId);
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
    fetch("/api/admin/seat-layouts")
      .then(async (response) => readApiResponse(response, "Could not load the screen seat layouts."))
      .then((data) => {
        if (!active) return;
        const items = data.cinemas || [];
        setCinemas(items);
        const first = items.flatMap((cinema) => cinema.auditoriums || [])[0];
        if (first) {
          const next = normalizeSeatLayout(first.layout);
          layoutRef.current = next;
          setSelectedId(String(first.id));
          setLayout(next);
          setInitialLayout(clone(next));
          setHasSavedLayout(first.has_saved_layout);
          setPresetId(first.screen_type || "custom");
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
    if (dirty && !window.confirm("Discard your unsaved seat layout changes?")) return;
    const screen = screens.find((item) => String(item.id) === String(id));
    if (!screen) return;
    installLayout(screen.layout);
    setSelectedId(String(screen.id));
    setInitialLayout(normalizeSeatLayout(screen.layout));
    setHasSavedLayout(screen.has_saved_layout);
    setPresetId(screen.screen_type || "custom");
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
    if (!dirty || !window.confirm("Discard all unsaved changes and restore the layout as it was when you opened this screen?")) return;
    installLayout(initialLayout);
    setPresetId(selectedScreen?.screen_type || "custom");
    setPast([]); setFuture([]); setError(""); setMessage("Unsaved changes discarded.");
  }

  function resetLayout() {
    if (!window.confirm("Reset this screen to its original reference layout? You can review it and undo before saving.")) return;
    const next = createDefaultSeatLayout(selectedScreen?.screen_type || presetId, selectedScreen?.name || "");
    setPresetId(selectedScreen?.screen_type || "custom");
    installLayout(next, true);
    setError(""); setMessage("Reference layout restored in this draft. Save layout to apply it to future showtimes.");
  }

  function applyPreset() {
    if (!window.confirm("Load this reference preset into the current draft? You can undo before saving.")) return;
    installLayout(createDefaultSeatLayout(presetId, selectedScreen?.name || ""), true);
    setError(""); setMessage("Preset loaded into the draft. Save layout to apply it to future showtimes.");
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
      const response = await fetch("/api/admin/seat-layouts", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ auditoriumId: Number(selectedId), layout }) });
      const data = await readApiResponse(response, "Could not save the seat layout.");
      const next = normalizeSeatLayout(data.layout);
      installLayout(next);
      setInitialLayout(clone(next));
      setHasSavedLayout(true);
      setPast([]); setFuture([]);
      setCinemas((current) => current.map((cinema) => ({ ...cinema, auditoriums: cinema.auditoriums.map((screen) => String(screen.id) === selectedId ? { ...screen, layout: clone(next), has_saved_layout: true } : screen) })));
      setMessage("Layout saved. It will be used by new showtimes; existing showtimes and bookings retain their original seats.");
    } catch (cause) { setError(cause.message); }
    finally { setSaving(false); }
  }

  const seatsCount = layout?.rows.reduce((sum, row) => sum + row.seats.length, 0) || 0;
  if (loading) return <section className="admin-panel"><p className="muted">Loading seat layouts...</p></section>;

  const screen = layout?.screen || { width: 100, distance: 34, alignment: "center" };
  const screenAlign = screen.alignment === "left" ? "start" : screen.alignment === "right" ? "end" : "center";

  return <>
    <section className="admin-panel seat-layout-toolbar">
      <div><h2>Choose a screen</h2><p className="field-help">Each cinema screen has its own layout template. Saving changes the seats used when you create future showtimes.</p></div>
      <div className="seat-layout-screen-select"><label>Cinema screen<select value={selectedId} onChange={(event) => selectScreen(event.target.value)}>{cinemas.map((cinema) => <optgroup key={cinema.id} label={`${cinema.name} - ${cinema.city}`}>{cinema.auditoriums.map((item) => <option key={item.id} value={item.id}>{item.name} - {item.screen_type_name || item.screen_type}{item.status === "inactive" ? " (inactive)" : ""}</option>)}</optgroup>)}</select></label>
        {selectedScreen && <span className="screen-type-tag">{selectedScreen.cinema_name} · {selectedScreen.screen_type_name || selectedScreen.screen_type} · {seatsCount} seats</span>}
      </div>
      {!screens.length && <p className="muted">Create a cinema screen first in Admin &gt; Cinemas.</p>}
    </section>
    {error && <div className="notice notice-error">{error}</div>}{message && <div className="notice notice-success">{message}</div>}
    {layout && selectedScreen && <section className="admin-panel seat-layout-editor">
      <div className="seat-layout-editor-heading"><div><p className="eyebrow">SEAT LAYOUT</p><h2>{selectedScreen.name}</h2><span className="field-help">{hasSavedLayout ? "Custom layout saved" : "Showing the reference preset; save after making changes."}</span></div>
        <div className="seat-layout-save"><label>Reference preset<select value={presetId} onChange={(event) => setPresetId(event.target.value)}>{PRESETS.map(([id, name]) => <option value={id} key={id}>{name}</option>)}</select></label><button className="button button-small button-quiet" type="button" onClick={applyPreset}>Load preset</button><button className="button button-small button-quiet" type="button" onClick={resetLayout}>Reset layout</button><button className="button button-small" disabled={saving || !dirty} onClick={save}>{saving ? "Saving..." : "Save layout"}</button></div>
      </div>
      <div className="seat-layout-history"><button className="button button-small button-quiet" type="button" onClick={undo} disabled={!past.length}>Undo</button><button className="button button-small button-quiet" type="button" onClick={redo} disabled={!future.length}>Redo</button>{dirty && <button className="button button-small button-quiet" type="button" onClick={discardChanges}>Discard changes</button>}<span className="field-help">{dirty ? "Draft has unsaved changes" : "All changes preview immediately"}</span></div>
      <div className="seat-editor-tabs" role="tablist" aria-label="Seat layout settings">
        <button type="button" role="tab" aria-selected={tab === "rows"} className={tab === "rows" ? "active" : ""} onClick={() => setTab("rows")}>Seat rows</button>
        <button type="button" role="tab" aria-selected={tab === "space"} className={tab === "space" ? "active" : ""} onClick={() => setTab("space")}>Aisles &amp; screen</button>
        <button type="button" role="tab" aria-selected={tab === "categories"} className={tab === "categories" ? "active" : ""} onClick={() => setTab("categories")}>Seat categories &amp; prices</button>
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
