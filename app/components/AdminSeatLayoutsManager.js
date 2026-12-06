"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatMoney } from "@/lib/format";
import { getSeatMapGeometry, normalizeSeatLayout } from "@/lib/seat-layouts";
import { readApiResponse } from "@/lib/api-response";

const clone = (value) => JSON.parse(JSON.stringify(value));
const maxPosition = (row) => Math.max(0, ...(row?.seats || []).map((seat) => Number(seat.position) || 0));
const seatKey = (rowId, number) => `${rowId}:${number}`;

function seatNumberMatches(filter, number) {
  const query = String(filter || "").trim();
  if (!query) return true;
  const ranges = query.split(",").map((part) => part.trim()).filter(Boolean).map((part) => {
    const match = part.match(/^(\d+)\s*[-–]\s*(\d+)$/);
    if (match) return [Number(match[1]), Number(match[2])];
    if (/^\d+$/.test(part)) return [Number(part), Number(part)];
    return null;
  });
  if (ranges.length && ranges.every(Boolean)) return ranges.some(([start, end]) => number >= Math.min(start, end) && number <= Math.max(start, end));
  return String(number).includes(query);
}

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
  const [bulkSection, setBulkSection] = useState("seats");
  const [rowFilter, setRowFilter] = useState("");
  const [seatNumberFilter, setSeatNumberFilter] = useState("");
  const [seatCategoryFilter, setSeatCategoryFilter] = useState("");
  const [selectedRowIds, setSelectedRowIds] = useState([]);
  const [selectedSeatKeys, setSelectedSeatKeys] = useState([]);
  const [rowRangeDraft, setRowRangeDraft] = useState("");
  const [bulkMargins, setBulkMargins] = useState({ leftMargin: 0, rightMargin: 0, spacingAfter: 0 });
  const [bulkMarginFields, setBulkMarginFields] = useState({ leftMargin: false, rightMargin: false, spacingAfter: false });
  const [seatAddCounts, setSeatAddCounts] = useState({});
  const [seatAddPositions, setSeatAddPositions] = useState({});
  const [seatAddCategoryByRow, setSeatAddCategoryByRow] = useState({});
  const [seatPreviewAction, setSeatPreviewAction] = useState("");
  const [bulkCategoryId, setBulkCategoryId] = useState("");
  const [newBulkCategory, setNewBulkCategory] = useState({ name: "", price: "", color: "#7c3aed" });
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
  const visibleRows = useMemo(() => (layout?.rows || []).filter((row) => !rowFilter.trim() || row.label.toLocaleLowerCase().includes(rowFilter.trim().toLocaleLowerCase())), [layout, rowFilter]);
  const visibleSeats = useMemo(() => visibleRows.flatMap((row) => row.seats.filter((seat) => seatNumberMatches(seatNumberFilter, Number(seat.number)) && (!seatCategoryFilter || seat.categoryId === seatCategoryFilter)).map((seat) => ({ row, seat, key: seatKey(row.id, seat.number) }))), [visibleRows, seatNumberFilter, seatCategoryFilter]);

  useEffect(() => {
    if (!dirty) return undefined;
    const warnBeforeLeave = (event) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warnBeforeLeave);
    return () => window.removeEventListener("beforeunload", warnBeforeLeave);
  }, [dirty]);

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
    setSelectedRowIds([]); setSelectedSeatKeys([]); setSeatPreviewAction("");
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

  function resetLayout() {
    if (!dirty || !window.confirm("Restore this screen's last saved layout and name? Unsaved changes will be discarded.")) return;
    installLayout(initialLayout);
    setScreenName(initialScreenName);
    setPast([]); setFuture([]); setError(""); setMessage("Draft restored to this screen's last saved layout.");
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
    const category = layout.categories.find((item) => !item.paired) || layout.categories[0];
    const newSeatCount = category.paired ? 2 : 1;
    if (seatsCount + newSeatCount > 1800) { setError("A screen can have up to 1,800 seats."); return; }
    changeLayout((next) => {
      const label = nextRowLabel(next.rows);
      if (label) next.rows.push({ id: `row-${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`, label, leftMargin: 0, rightMargin: 0, spacingAfter: 0, seats: Array.from({ length: newSeatCount }, (_, index) => ({ number: index + 1, position: index + 1, categoryId: category.id })) });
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

  function resizeRow(index, value) {
    const row = layout.rows[index];
    const target = Number(value);
    if (!row || !Number.isSafeInteger(target) || target < 0 || target > 100) return false;
    const difference = target - row.seats.length;
    if (!difference) return true;
    if (difference > 0) {
      const category = layout.categories.find((item) => !item.paired) || layout.categories[0];
      if (category.paired && difference % 2 !== 0) { setError(`Add or remove ${category.name} seats in pairs.`); return false; }
      if (seatsCount + difference > 1800) { setError("A screen can have up to 1,800 seats."); return false; }
      if (maxPosition(row) + difference > 120) { setError("A row can use grid positions 1 through 120."); return false; }
      changeLayout((next) => {
        const current = next.rows[index];
        const usedNumbers = new Set(current.seats.map((seat) => Number(seat.number)));
        for (let count = 0; count < difference; count += 1) {
          let number = 1;
          while (usedNumbers.has(number)) number += 1;
          current.seats.push({ number, position: maxPosition(current) + 1, categoryId: category.id });
          usedNumbers.add(number);
        }
      });
      return true;
    }

    let toRemove = -difference;
    const removed = new Set();
    const sorted = [...row.seats].sort((a, b) => Number(b.position) - Number(a.position));
    while (toRemove > 0) {
      const singleSeat = sorted.find((seat) => !removed.has(Number(seat.number)) && !layout.categories.find((item) => item.id === seat.categoryId)?.paired);
      if (singleSeat) {
        removed.add(Number(singleSeat.number));
        toRemove -= 1;
        continue;
      }
      if (toRemove < 2) { setError("Seats in a paired class must be removed two at a time."); return false; }
      const pairedSeat = sorted.find((seat) => !removed.has(Number(seat.number)));
      const category = pairedSeat && layout.categories.find((item) => item.id === pairedSeat.categoryId);
      const pair = category?.paired ? row.seats.filter((seat) => seat.categoryId === category.id && !removed.has(Number(seat.number))).sort((a, b) => Number(b.position) - Number(a.position)) : [];
      if (pair.length < 2 || pair.length % 2 !== 0) { setError("Fix the paired seat selection before changing this row count."); return false; }
      removed.add(Number(pair[0].number));
      removed.add(Number(pair[1].number));
      toRemove -= 2;
    }
    changeLayout((next) => {
      next.rows[index].seats = next.rows[index].seats.filter((seat) => !removed.has(Number(seat.number)));
    });
    return true;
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

  function setVisibleSeatsSelected(checked) {
    const visibleKeys = new Set(visibleSeats.map((item) => item.key));
    setSelectedSeatKeys((current) => {
      const next = new Set(current);
      if (checked) for (const key of visibleKeys) next.add(key);
      else for (const key of visibleKeys) next.delete(key);
      return [...next];
    });
  }

  function toggleSeatSelection(key, checked) {
    setSelectedSeatKeys((current) => checked ? [...new Set([...current, key])] : current.filter((item) => item !== key));
  }

  function toggleBulkRow(rowId, checked) {
    const keys = visibleSeats.filter((item) => item.row.id === rowId).map((item) => item.key);
    if (!keys.length) return;
    setSelectedSeatKeys((current) => {
      const next = new Set(current);
      for (const key of keys) { if (checked) next.add(key); else next.delete(key); }
      return [...next];
    });
  }

  function toggleRowSelection(rowId, checked) {
    setSelectedRowIds((current) => checked ? [...new Set([...current, rowId])] : current.filter((id) => id !== rowId));
  }

  function toggleVisibleRows(checked) {
    const visibleIds = new Set(visibleRows.map((row) => row.id));
    setSelectedRowIds((current) => {
      const next = new Set(current);
      if (checked) for (const id of visibleIds) next.add(id);
      else for (const id of visibleIds) next.delete(id);
      return [...next];
    });
  }

  function selectRowRange() {
    const match = rowRangeDraft.trim().toUpperCase().match(/^([A-Z0-9]{1,4})\s*[-–]\s*([A-Z0-9]{1,4})$/);
    if (!match) { setError("Enter a row range such as A-F."); return; }
    const start = match[1], end = match[2];
    const low = start.localeCompare(end, undefined, { numeric: true }) <= 0 ? start : end;
    const high = low === start ? end : start;
    const ids = layout.rows.filter((row) => row.label.localeCompare(low, undefined, { numeric: true }) >= 0 && row.label.localeCompare(high, undefined, { numeric: true }) <= 0).map((row) => row.id);
    if (!ids.length) { setError("No rows match that range."); return; }
    setSelectedRowIds((current) => [...new Set([...current, ...ids])]);
    setError("");
  }

  function applyBulkRowSettings() {
    const fields = Object.entries(bulkMarginFields).filter(([, enabled]) => enabled).map(([field]) => field);
    if (!selectedRowIds.length) { setError("Select one or more rows first."); return; }
    if (!fields.length) { setError("Choose at least one row setting to apply."); return; }
    changeLayout((next) => {
      for (const row of next.rows) if (selectedRowIds.includes(row.id)) for (const field of fields) row[field] = Number(bulkMargins[field]) || 0;
    });
    setMessage(`Applied settings to ${selectedRowIds.length} selected row(s).`);
  }

  function resetSelectedRows() {
    if (!selectedRowIds.length) { setError("Select one or more rows first."); return; }
    if (!window.confirm(`Reset margins and row spacing for ${selectedRowIds.length} selected row(s)?`)) return;
    changeLayout((next) => {
      for (const row of next.rows) if (selectedRowIds.includes(row.id)) { row.leftMargin = 0; row.rightMargin = 0; row.spacingAfter = 0; }
    });
    setMessage(`Reset margins and spacing for ${selectedRowIds.length} selected row(s).`);
  }

  function addSeatsToSelectedRows() {
    const targets = layout.rows.filter((row) => selectedRowIds.includes(row.id) && Number(seatAddCounts[row.id]) > 0);
    if (!targets.length) { setError("Select rows and enter a seat count for at least one row."); return; }
    if (layout.rows.reduce((sum, row) => sum + row.seats.length, 0) + targets.reduce((sum, row) => sum + Number(seatAddCounts[row.id]), 0) > 1800) { setError("The selected additions would exceed 1,800 seats per screen."); return; }
    if (targets.some((row) => row.seats.length + Number(seatAddCounts[row.id]) > 100 || maxPosition(row) + Number(seatAddCounts[row.id]) > 120)) { setError("The selected rows would exceed 100 seats or grid position 120."); return; }
    if (targets.some((row) => { const categoryId = seatAddCategoryByRow[row.id] || layout.categories.find((item) => !item.paired)?.id || layout.categories[0].id; const category = layout.categories.find((item) => item.id === categoryId); return category?.paired && (row.seats.filter((seat) => seat.categoryId === categoryId).length + Number(seatAddCounts[row.id])) % 2 !== 0; })) { setError("Add seats assigned to a paired category in even numbers per row."); return; }
    if (targets.some((row) => { const config = seatAddPositions[row.id] || {}; const at = Number(config.position || 1); return config.mode === "position" && (!Number.isSafeInteger(at) || at < 1 || at > maxPosition(row) + 1); })) { setError("Choose an insertion position within each selected row."); return; }
    changeLayout((next) => {
      for (const row of next.rows) {
        if (!selectedRowIds.includes(row.id)) continue;
        const count = Number(seatAddCounts[row.id]) || 0;
        if (!count) continue;
        const placement = seatAddPositions[row.id]?.mode || "right";
        const max = maxPosition(row);
        const insertAt = placement === "left" ? 1 : placement === "right" ? max + 1 : Number(seatAddPositions[row.id]?.position || 1);
        if (!Number.isSafeInteger(insertAt) || insertAt < 1 || insertAt > max + 1) continue;
        const usedNumbers = new Set(row.seats.map((seat) => Number(seat.number)));
        for (const seat of row.seats) if (Number(seat.position) >= insertAt) seat.position += count;
        let number = 1;
        const additions = [];
        for (let index = 0; index < count; index += 1) {
          while (usedNumbers.has(number)) number += 1;
          additions.push({ number, position: insertAt + index, categoryId: seatAddCategoryByRow[row.id] || next.categories.find((item) => !item.paired)?.id || next.categories[0].id });
          usedNumbers.add(number++);
        }
        row.seats.push(...additions);
        row.seats.sort((a, b) => a.position - b.position);
      }
    });
    setSeatAddCounts({});
    setMessage(`Added seats to ${targets.length} selected row(s). Existing seat numbers were preserved.`);
  }

  function openSeatPreview(action) {
    if (!selectedSeatKeys.length) { setError("Select one or more seats first."); return; }
    if (action === "category" && !bulkCategoryId) { setError("Choose a category for the selected seats."); return; }
    setSeatPreviewAction(action);
    setError("");
  }

  function applySeatPreview() {
    const selectedKeys = new Set(selectedSeatKeys);
    const affected = layout.rows.flatMap((row) => row.seats.filter((seat) => selectedKeys.has(seatKey(row.id, seat.number))).map((seat) => ({ rowId: row.id, seatNumber: seat.number })));
    if (!affected.length) { setSeatPreviewAction(""); return; }
    if (seatPreviewAction === "price") {
      const name = newBulkCategory.name.trim();
      const price = Number(newBulkCategory.price);
      if (!name || name.length > 40 || !Number.isSafeInteger(price) || price < 1 || price > 99999999) { setError("Enter a category name and whole-number price from 1 to 99,999,999 THB."); return; }
      if (layout.categories.length >= 10) { setError("A screen can have up to 10 categories."); return; }
      if (layout.categories.some((category) => category.name.toLocaleLowerCase() === name.toLocaleLowerCase())) { setError("That category already exists. Use category assignment or choose a new name to avoid changing other seats."); return; }
      const category = { id: `category-${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`, name, price, color: newBulkCategory.color, paired: false };
      changeLayout((next) => {
        next.categories.push(category);
        for (const row of next.rows) for (const seat of row.seats) if (selectedKeys.has(seatKey(row.id, seat.number))) seat.categoryId = category.id;
      });
      setNewBulkCategory({ name: "", price: "", color: "#7c3aed" });
      setMessage(`Created ${category.name} at ${formatMoney(category.price)} and assigned it to ${affected.length} selected seats.`);
    } else if (seatPreviewAction === "category") {
      changeLayout((next) => { for (const row of next.rows) for (const seat of row.seats) if (selectedKeys.has(seatKey(row.id, seat.number))) seat.categoryId = bulkCategoryId; });
      const category = layout.categories.find((item) => item.id === bulkCategoryId);
      setMessage(`Assigned ${category?.name || "the selected category"} to ${affected.length} selected seats.`);
    } else if (seatPreviewAction === "remove") {
      changeLayout((next) => { for (const row of next.rows) row.seats = row.seats.filter((seat) => !selectedKeys.has(seatKey(row.id, seat.number))); });
      setMessage(`Removed ${affected.length} seat(s). Remaining seat numbers and positions were left unchanged.`);
    }
    setSelectedSeatKeys([]);
    setSeatPreviewAction("");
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
      const updated = Number(data.updatedShowtimeCount || 0);
      const preserved = Number(data.preservedShowtimeCount || 0);
      setMessage(`Saved. Updated ${updated} upcoming showtime${updated === 1 ? "" : "s"}${preserved ? `; kept ${preserved} showtime${preserved === 1 ? "" : "s"} with bookings or holds unchanged` : ""}.`);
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
        <div className="seat-layout-save"><button className="button button-small" disabled={saving} onClick={save}>{saving ? "Saving..." : "Save and update upcoming shows"}</button></div>
      </div>
      <p className="seat-layout-sync-note">Upcoming shows without bookings will use this layout. Shows with a booking or active hold keep their seats and layout unchanged.</p>
      <div className="seat-layout-history"><button className="button button-small button-quiet" type="button" onClick={undo} disabled={!past.length}>Undo</button><button className="button button-small button-quiet" type="button" onClick={redo} disabled={!future.length}>Redo</button><button className="button button-small button-quiet" type="button" onClick={resetLayout} disabled={!dirty}>Reset layout</button><span className="field-help">{dirty ? "Unsaved changes" : "Changes preview immediately"}</span></div>
      <div className="seat-editor-tabs">
        <button type="button" aria-pressed={tab === "rows"} className={tab === "rows" ? "active" : ""} onClick={() => setTab("rows")}>Seat rows</button>
        <details className="seat-editor-more-controls"><summary>More controls</summary><div className="seat-editor-more-buttons">
          <button type="button" aria-pressed={tab === "bulk"} className={tab === "bulk" ? "active" : ""} onClick={() => setTab("bulk")}>Bulk tools</button>
          <button type="button" aria-pressed={tab === "space"} className={tab === "space" ? "active" : ""} onClick={() => setTab("space")}>Aisles &amp; screen</button>
          <button type="button" aria-pressed={tab === "categories"} className={tab === "categories" ? "active" : ""} onClick={() => setTab("categories")}>Seat classes &amp; prices</button>
          <button type="button" aria-pressed={tab === "presets"} className={tab === "presets" ? "active" : ""} onClick={() => setTab("presets")}>Presets ({presets.length})</button>
        </div></details>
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
        <div className="seat-row-editor-heading"><div><h3>Seats by row</h3><p className="field-help">Add a row, set its name and seat count, then open a row to change spacing or individual seats.</p></div><button className="button button-small" type="button" onClick={addRow}>Add row</button></div>
        {layout.rows.map((row, rowIndex) => <article className="seat-row-card" key={row.id}>
          <div className="seat-row-card-heading"><label>Row name<input maxLength={4} value={row.label} onChange={(event) => updateRow(rowIndex, "label", event.target.value)} /></label><label className="seat-row-count-field">Seats<input key={`${row.id}-${row.seats.length}`} type="number" min="0" max="100" defaultValue={row.seats.length} onBlur={(event) => { if (!resizeRow(rowIndex, event.currentTarget.value)) event.currentTarget.value = String(row.seats.length); }} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} /></label><details className="seat-row-actions"><summary>Row actions</summary><div><button className="button button-small button-quiet" type="button" disabled={rowIndex === 0} onClick={() => moveRow(rowIndex, -1)}>Move up</button><button className="button button-small button-quiet" type="button" disabled={rowIndex === layout.rows.length - 1} onClick={() => moveRow(rowIndex, 1)}>Move down</button><button className="button button-small button-quiet" type="button" onClick={() => duplicateRow(rowIndex)}>Duplicate row</button><button className="button button-small button-danger" type="button" onClick={() => removeRow(rowIndex)}>Remove row</button></div></details></div>
          <details className="seat-row-options-disclosure"><summary>Margins and row spacing</summary><div className="seat-row-options"><label>Left margin (seat spaces)<input type="number" min="0" max="40" value={row.leftMargin || 0} onChange={(event) => updateRow(rowIndex, "leftMargin", event.target.value)} /></label><label>Right margin (seat spaces)<input type="number" min="0" max="40" value={row.rightMargin || 0} onChange={(event) => updateRow(rowIndex, "rightMargin", event.target.value)} /></label><label>Space after row (row heights)<input type="number" min="0" max="20" step="0.5" value={row.spacingAfter || 0} onChange={(event) => updateRow(rowIndex, "spacingAfter", event.target.value)} /></label></div></details>
          <details className="seat-row-seat-settings"><summary>Individual seat numbers and categories ({row.seats.length})</summary><div className="seat-row-card-seats">{[...row.seats].sort((a, b) => a.position - b.position).map((seat) => { const seatIndex = row.seats.indexOf(seat); return <div className="seat-layout-seat-card" key={`${row.id}-seat-${seatIndex}`}>
            <div className="seat-layout-seat-card-title"><span style={{ backgroundColor: categoryMap.get(seat.categoryId)?.color || "#58616f" }}></span><strong>{row.label}{seat.number}</strong><button className="icon-button" type="button" onClick={() => removeSeat(rowIndex, seatIndex)} aria-label={`Remove seat ${row.label}${seat.number}`}>Remove</button></div>
            <label>Seat number<input type="number" min="1" max="999" value={seat.number} onChange={(event) => updateSeat(rowIndex, seatIndex, "number", event.target.value)} /></label>
            <label>Grid position<input type="number" min="1" max="120" value={seat.position} onChange={(event) => updateSeat(rowIndex, seatIndex, "position", event.target.value)} /></label>
            <label>Category<select value={seat.categoryId} onChange={(event) => updateSeat(rowIndex, seatIndex, "categoryId", event.target.value)}>{layout.categories.map((category) => <option value={category.id} key={category.id}>{category.name} · {formatMoney(category.price || 0)}</option>)}</select></label>
          </div>; })}</div></details>
        </article>)}
      </div>}
      {tab === "bulk" && <div className="seat-bulk-editor">
        <div className="seat-bulk-subtabs" role="tablist" aria-label="Bulk layout tools"><button type="button" className={bulkSection === "seats" ? "active" : ""} onClick={() => setBulkSection("seats")}>Seats and categories</button><button type="button" className={bulkSection === "rows" ? "active" : ""} onClick={() => setBulkSection("rows")}>Rows and seat counts</button></div>
        {bulkSection === "seats" && <>
          <div className="seat-row-editor-heading"><div><h3>Bulk seat selection</h3><p className="field-help">Filter seats by row, number or category, then select across as many rows as you need. Removal keeps the remaining numbers and positions in place.</p></div></div>
          <div className="seat-bulk-filters"><label>Filter rows<input value={rowFilter} onChange={(event) => setRowFilter(event.target.value)} placeholder="For example, A or A–F" /></label><label>Seat number or ranges<input value={seatNumberFilter} onChange={(event) => setSeatNumberFilter(event.target.value)} placeholder="1, 3, 5-10, 15-20" /></label><label>Existing category<select value={seatCategoryFilter} onChange={(event) => setSeatCategoryFilter(event.target.value)}><option value="">All categories</option>{layout.categories.map((category) => <option value={category.id} key={category.id}>{category.name}</option>)}</select></label></div>
          <div className="seat-bulk-toolbar"><span>{visibleSeats.length} visible · {selectedSeatKeys.length} selected</span><button className="button button-small button-quiet" type="button" onClick={() => setVisibleSeatsSelected(true)} disabled={!visibleSeats.length}>Select all visible</button><button className="button button-small button-quiet" type="button" onClick={() => setVisibleSeatsSelected(false)} disabled={!selectedSeatKeys.length}>Deselect visible</button><button className="button button-small button-quiet" type="button" onClick={() => setSelectedSeatKeys([])} disabled={!selectedSeatKeys.length}>Clear selection</button></div>
          <div className="seat-bulk-list">{visibleRows.map((row) => {
            const rowSeats = visibleSeats.filter((item) => item.row.id === row.id);
            if (!rowSeats.length) return null;
            const checkedCount = rowSeats.filter((item) => selectedSeatKeys.includes(item.key)).length;
            return <section className="seat-bulk-row" key={row.id}><div className="seat-bulk-row-heading"><label><input type="checkbox" checked={checkedCount === rowSeats.length && rowSeats.length > 0} ref={(node) => { if (node) node.indeterminate = checkedCount > 0 && checkedCount < rowSeats.length; }} onChange={(event) => toggleBulkRow(row.id, event.target.checked)} /><strong>Row {row.label}</strong></label><span>{rowSeats.length} shown · {checkedCount} selected</span></div><div className="seat-bulk-seat-grid">{rowSeats.map(({ seat, key }) => { const category = categoryMap.get(seat.categoryId); return <label className="seat-bulk-seat" key={key}><input type="checkbox" checked={selectedSeatKeys.includes(key)} onChange={(event) => toggleSeatSelection(key, event.target.checked)} /><span style={{ "--preview-seat-color": category?.color || "#58616f" }}>{row.label}{seat.number}</span><small>{category?.name} · {formatMoney(category?.price || 0)}</small></label>; })}</div></section>;
          })}{!visibleSeats.length && <p className="muted">No seats match these filters.</p>}</div>
          <div className="seat-bulk-actions"><button className="button button-small button-danger" type="button" onClick={() => openSeatPreview("remove")} disabled={!selectedSeatKeys.length}>Preview removal</button><label>Assign category<select value={bulkCategoryId} onChange={(event) => setBulkCategoryId(event.target.value)}><option value="">Choose category</option>{layout.categories.map((category) => <option key={category.id} value={category.id}>{category.name} · {formatMoney(category.price)}</option>)}</select></label><button className="button button-small" type="button" onClick={() => openSeatPreview("category")} disabled={!selectedSeatKeys.length}>Preview category assignment</button></div>
          <div className="seat-bulk-price"><strong>Set a different price for selected seats</strong><p className="field-help">Creates a separate category so other seats using existing categories keep their current prices.</p><label>New category name<input maxLength={40} value={newBulkCategory.name} onChange={(event) => setNewBulkCategory((current) => ({ ...current, name: event.target.value }))} /></label><label>Ticket price (THB)<input type="number" min="1" max="99999999" step="1" value={newBulkCategory.price} onChange={(event) => setNewBulkCategory((current) => ({ ...current, price: event.target.value }))} /></label><label>Seat color<input type="color" value={newBulkCategory.color} onChange={(event) => setNewBulkCategory((current) => ({ ...current, color: event.target.value }))} /></label><button className="button button-small" type="button" onClick={() => openSeatPreview("price")} disabled={!selectedSeatKeys.length || layout.categories.length >= 10}>Preview price category</button></div>
          {seatPreviewAction && <div className="seat-bulk-preview"><strong>Preview: {seatPreviewAction === "remove" ? "remove" : seatPreviewAction === "category" ? "assign category to" : "set a new price for"} {selectedSeatKeys.length} selected seat(s)</strong><p>{layout.rows.flatMap((row) => row.seats.filter((seat) => selectedSeatKeys.includes(seatKey(row.id, seat.number))).map((seat) => `${row.label}${seat.number}`)).slice(0, 60).join(", ")}{selectedSeatKeys.length > 60 ? ` and ${selectedSeatKeys.length - 60} more` : ""}</p>{seatPreviewAction === "category" && <small>New category: {layout.categories.find((category) => category.id === bulkCategoryId)?.name}</small>}{seatPreviewAction === "price" && <small>{newBulkCategory.name || "New category"} · {newBulkCategory.price ? formatMoney(Number(newBulkCategory.price)) : "price not set"} · only these seats will be assigned</small>}<div><button className="button button-small" type="button" onClick={applySeatPreview}>Apply to draft</button><button className="button button-small button-quiet" type="button" onClick={() => setSeatPreviewAction("")}>Cancel</button></div></div>}
        </>}
        {bulkSection === "rows" && <>
          <div className="seat-row-editor-heading"><div><h3>Bulk row customization</h3><p className="field-help">Select multiple rows, apply common margins or spacing, and enter per-row overrides in the table. Row spacing supports half-row increments.</p></div></div>
          <div className="seat-bulk-toolbar"><span>{visibleRows.length} visible rows · {selectedRowIds.length} selected</span><button className="button button-small button-quiet" type="button" onClick={() => toggleVisibleRows(true)}>Select all visible</button><button className="button button-small button-quiet" type="button" onClick={() => toggleVisibleRows(false)}>Deselect visible</button><label className="seat-row-range">Select row range<input value={rowRangeDraft} onChange={(event) => setRowRangeDraft(event.target.value)} placeholder="A-F" /></label><button className="button button-small button-outline" type="button" onClick={selectRowRange}>Add range</button></div>
          <div className="seat-bulk-common-settings">{[["leftMargin","Left margin (seat spaces)",0,40,1],["rightMargin","Right margin (seat spaces)",0,40,1],["spacingAfter","Space after row (row heights)",0,20,0.5]].map(([field,label,min,max,step]) => <label className="seat-bulk-setting" key={field}><span><input type="checkbox" checked={bulkMarginFields[field]} onChange={(event) => setBulkMarginFields((current) => ({ ...current, [field]: event.target.checked }))} />{label}</span><input type="number" min={min} max={max} step={step} value={bulkMargins[field]} onChange={(event) => setBulkMargins((current) => ({ ...current, [field]: Math.max(min, Math.min(max, Number(event.target.value) || 0)) }))} /></label>)}</div>
          <div className="seat-bulk-actions"><button className="button button-small" type="button" onClick={applyBulkRowSettings} disabled={!selectedRowIds.length}>Apply checked settings to selected rows</button><button className="button button-small button-quiet" type="button" onClick={resetSelectedRows} disabled={!selectedRowIds.length}>Reset selected rows</button></div>
          <div className="seat-bulk-row-table">{visibleRows.map((row) => { const index = layout.rows.findIndex((item) => item.id === row.id); return <div className="seat-bulk-row-settings" key={row.id}><label className="seat-bulk-row-select"><input type="checkbox" checked={selectedRowIds.includes(row.id)} onChange={(event) => toggleRowSelection(row.id, event.target.checked)} /><strong>Row {row.label}</strong><small>{row.seats.length} seats</small></label><label>Left<input type="number" min="0" max="40" value={row.leftMargin || 0} onChange={(event) => updateRow(index, "leftMargin", event.target.value)} /></label><label>Right<input type="number" min="0" max="40" value={row.rightMargin || 0} onChange={(event) => updateRow(index, "rightMargin", event.target.value)} /></label><label>Space after<input type="number" min="0" max="20" step="0.5" value={row.spacingAfter || 0} onChange={(event) => updateRow(index, "spacingAfter", event.target.value)} /></label><label>Add seats<input type="number" min="0" max={100-row.seats.length} value={seatAddCounts[row.id] || 0} onChange={(event) => setSeatAddCounts((current) => ({ ...current, [row.id]: Math.max(0,Math.min(100-row.seats.length,Number(event.target.value)||0)) }))} /></label><label>New category<select value={seatAddCategoryByRow[row.id] || layout.categories.find((category) => !category.paired)?.id || layout.categories[0].id} onChange={(event) => setSeatAddCategoryByRow((current) => ({ ...current, [row.id]: event.target.value }))}>{layout.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label><label>Insert<select value={seatAddPositions[row.id]?.mode || "right"} onChange={(event) => setSeatAddPositions((current) => ({ ...current, [row.id]: { ...(current[row.id] || {}), mode: event.target.value } }))}><option value="left">Left</option><option value="right">Right</option><option value="position">At position</option></select></label>{seatAddPositions[row.id]?.mode === "position" && <label>Position<input type="number" min="1" max={maxPosition(row)+1} value={seatAddPositions[row.id]?.position || 1} onChange={(event) => setSeatAddPositions((current) => ({ ...current, [row.id]: { ...(current[row.id] || {}), position: event.target.value } }))} /></label>}</div>; })}</div>
          <div className="seat-bulk-actions"><button className="button button-small" type="button" onClick={addSeatsToSelectedRows} disabled={!selectedRowIds.length}>Add entered seats to selected rows</button></div>
        </>}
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
          <label>Category name<input maxLength={40} value={category.name} onChange={(event) => updateCategory(category.id, "name", event.target.value)} /></label><label>Ticket price (THB)<input type="number" min="1" max="99999999" step="1" value={category.price} onChange={(event) => updateCategory(category.id, "price", event.target.value)} /></label><label>Seat color<input type="color" value={category.color} onChange={(event) => updateCategory(category.id, "color", event.target.value)} /></label><label className="seat-category-pair"><input type="checkbox" checked={Boolean(category.paired)} onChange={(event) => updateCategory(category.id, "paired", event.target.checked)} />Select seats in pairs</label>
          <span>{used} seats use this category</span><button className="button button-small button-danger" type="button" disabled={used > 0 || layout.categories.length <= 1} title={used > 0 ? "Reassign seats before removing this category" : undefined} onClick={() => deleteCategory(category)}>Delete</button>
        </article>; })}
      </div>}
      <div className="seat-layout-footer"><span className="field-help">{dirty ? "Unsaved changes" : hasSavedLayout ? "Layout saved" : "Default layout not saved yet"} · Seat IDs and any bookings are retained.</span></div>
    </section>}
  </>;
}
