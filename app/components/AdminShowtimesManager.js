"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatDateTime } from "@/lib/format";
import { getScreenPreset } from "@/lib/screen-presets";

function localDateValue(date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

function getDefaultDate() {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return localDateValue(tomorrow);
}

function timeLabel(value) {
  const [hours, minutes] = value.split(":").map(Number);
  const time = new Date(2000, 0, 1, hours, minutes);
  return time.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function endTimeLabel(value, runtime) {
  const [hours, minutes] = value.split(":").map(Number);
  const end = new Date(2000, 0, 1, hours, minutes + runtime);
  return end.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function isPastTime(date, time) {
  return new Date(`${date}T${time}:00`).getTime() <= Date.now();
}

function showDateLabel(value) {
  return new Date(`${value}T12:00:00`).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric" });
}

function TriStateCheckbox({ ids, selectedIds, onToggle, label, className = "hierarchy-check" }) {
  const inputRef = useRef(null);
  const count = ids.filter((id) => selectedIds.includes(String(id))).length;
  const checked = ids.length > 0 && count === ids.length;
  const mixed = count > 0 && count < ids.length;
  useEffect(() => { if (inputRef.current) inputRef.current.indeterminate = mixed; }, [mixed]);
  return <label className={className}><input ref={inputRef} type="checkbox" checked={checked} onChange={(event) => onToggle(ids, event.target.checked)} /><span>{label}</span></label>;
}

export default function AdminShowtimesManager() {
  const [data, setData] = useState({ movies: [], cinemas: [], showtimes: [] });
  const [form, setForm] = useState({ movieId: "" });
  const [dateToAdd, setDateToAdd] = useState(getDefaultDate());
  const [selectedDates, setSelectedDates] = useState([getDefaultDate()]);
  const [rangeStart, setRangeStart] = useState(getDefaultDate());
  const [rangeEnd, setRangeEnd] = useState(getDefaultDate());
  const [monthToAdd, setMonthToAdd] = useState(getDefaultDate().slice(0, 7));
  const [excludedRangeDates, setExcludedRangeDates] = useState([]);
  const [excludeDateDraft, setExcludeDateDraft] = useState("");
  const [selectedCinemaIds, setSelectedCinemaIds] = useState([]);
  const [selectedAuditoriumIdsByCinema, setSelectedAuditoriumIdsByCinema] = useState({});
  const [pricesByAuditorium, setPricesByAuditorium] = useState({});
  const [selectedTimesByAuditorium, setSelectedTimesByAuditorium] = useState({});
  const [customTimesByAuditorium, setCustomTimesByAuditorium] = useState({});
  const [customTimeDraftsByAuditorium, setCustomTimeDraftsByAuditorium] = useState({});
  const [availability, setAvailability] = useState({ publicVisibility: true, manualBookingEnabled: true, announcementAt: "", bookingOpensAt: "", bookingClosesAt: "" });
  const [scheduleGroups, setScheduleGroups] = useState([]);
  const [removalMovieId, setRemovalMovieId] = useState("");
  const [removalScope, setRemovalScope] = useState("all");
  const [removalCinemaIds, setRemovalCinemaIds] = useState([]);
  const [removing, setRemoving] = useState(false);
  const [bulkError, setBulkError] = useState("");
  const [bulkMessage, setBulkMessage] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [showtimeSearch, setShowtimeSearch] = useState("");
  const [showtimeMovieFilter, setShowtimeMovieFilter] = useState("");
  const [showtimeFromDate, setShowtimeFromDate] = useState("");
  const [showtimeToDate, setShowtimeToDate] = useState("");
  const [selectedShowtimeIds, setSelectedShowtimeIds] = useState([]);
  const [expandedShowtimeCinemas, setExpandedShowtimeCinemas] = useState([]);
  const [expandedShowtimeScreens, setExpandedShowtimeScreens] = useState([]);
  const [bulkAvailabilityStatus, setBulkAvailabilityStatus] = useState("booking_open");
  const [bulkAnnouncementAt, setBulkAnnouncementAt] = useState("");
  const [bulkBookingOpensAt, setBulkBookingOpensAt] = useState("");
  const [bulkBookingClosesAt, setBulkBookingClosesAt] = useState("");
  const [bulkPublicVisibility, setBulkPublicVisibility] = useState(true);
  const [bulkManualBooking, setBulkManualBooking] = useState(true);
  const [bulkUpdateWindows, setBulkUpdateWindows] = useState(false);
  const [bulkApplying, setBulkApplying] = useState(false);
  const [bulkManageError, setBulkManageError] = useState("");
  const [bulkManageMessage, setBulkManageMessage] = useState("");

  function categoriesForScreen(screenType, screenName, screenCategories) {
    return screenCategories?.length ? screenCategories : getScreenPreset(screenType, screenName).categories;
  }

  function defaultSeatPrices(screenType, screenName, screenCategories) {
    return Object.fromEntries(categoriesForScreen(screenType, screenName, screenCategories).map((category) => [category.name, String(category.price)]));
  }

  async function load() {
    const response = await fetch("/api/admin/showtimes");
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.message || "Could not load showtimes.");
    setData(result);
  }

  useEffect(() => {
    let active = true;
    fetch("/api/admin/showtimes").then(async (response) => {
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || "Could not load showtimes.");
      return result;
    }).then((result) => { if (active) setData(result); }).catch((loadError) => { if (active) setError(loadError.message); });
    return () => { active = false; };
  }, []);

  const selectedMovie = useMemo(() => data.movies.find((movie) => String(movie.id) === form.movieId), [data.movies, form.movieId]);
  const auditoriumsById = useMemo(() => new Map(data.cinemas.flatMap((cinema) => cinema.auditoriums).map((screen) => [String(screen.auditorium_id), screen])), [data.cinemas]);
  const removalMovies = useMemo(() => {
    const options = new Map(data.movies.map((movie) => [String(movie.id), { id: movie.id, title: movie.title }]));
    for (const show of data.showtimes) if (!options.has(String(show.movie_id))) options.set(String(show.movie_id), { id: show.movie_id, title: show.movie_title });
    return [...options.values()].sort((a, b) => a.title.localeCompare(b.title));
  }, [data.movies, data.showtimes]);
  const removalCinemas = useMemo(() => {
    const options = new Map(data.cinemas.map((cinema) => [String(cinema.id), { id: cinema.id, name: cinema.name, city: cinema.city }]));
    for (const show of data.showtimes) if (!options.has(String(show.cinema_id))) options.set(String(show.cinema_id), { id: show.cinema_id, name: show.cinema_name, city: "" });
    return [...options.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [data.cinemas, data.showtimes]);
  const runtime = Number(selectedMovie?.runtime_minutes || 120);
  const suggestedTimesByAuditorium = useMemo(() => {
    const suggestions = {};
    for (const cinema of data.cinemas) for (const auditorium of cinema.auditoriums) {
      const id = String(auditorium.auditorium_id);
      suggestions[id] = [...new Set(data.showtimes
        .filter((show) => String(show.auditorium_id) === id)
        .map((show) => String(show.start_at || "").slice(11, 16))
        .filter((time) => /^\d{2}:\d{2}$/.test(time)))].sort();
    }
    return suggestions;
  }, [data.cinemas, data.showtimes]);
  const selectedScreenIds = selectedCinemaIds.flatMap((cinemaId) => selectedAuditoriumIdsByCinema[cinemaId] || []);
  const selectedShowCount = selectedDates.length * selectedScreenIds.reduce((count, auditoriumId) => count + (selectedTimesByAuditorium[auditoriumId]?.length || 0), 0);
  const hasUnsubmittedSchedule = scheduleGroups.length > 0 || selectedScreenIds.length > 0;
  const filteredShowtimes = useMemo(() => {
    const query = showtimeSearch.trim().toLocaleLowerCase();
    return data.showtimes.filter((show) => {
      const date = String(show.start_at || "").slice(0, 10);
      return (!showtimeMovieFilter || String(show.movie_id) === showtimeMovieFilter)
        && (!showtimeFromDate || date >= showtimeFromDate)
        && (!showtimeToDate || date <= showtimeToDate)
        && (!query || [show.movie_title, show.cinema_name, show.auditorium_name, show.start_at].some((value) => String(value || "").toLocaleLowerCase().includes(query)));
    });
  }, [data.showtimes, showtimeSearch, showtimeMovieFilter, showtimeFromDate, showtimeToDate]);
  const showtimeHierarchy = useMemo(() => {
    const cinemas = new Map();
    for (const show of filteredShowtimes) {
      const cinemaKey = String(show.cinema_id);
      if (!cinemas.has(cinemaKey)) cinemas.set(cinemaKey, { id: cinemaKey, name: show.cinema_name, screens: new Map() });
      const cinema = cinemas.get(cinemaKey);
      const screenKey = String(show.auditorium_id);
      if (!cinema.screens.has(screenKey)) cinema.screens.set(screenKey, { id: screenKey, name: show.auditorium_name, showtimes: [] });
      cinema.screens.get(screenKey).showtimes.push(show);
    }
    return [...cinemas.values()].map((cinema) => ({ ...cinema, screens: [...cinema.screens.values()].map((screen) => ({ ...screen, showtimes: screen.showtimes.sort((a, b) => String(a.start_at).localeCompare(String(b.start_at))) })) })).sort((a, b) => a.name.localeCompare(b.name));
  }, [filteredShowtimes]);
  const filteredShowtimeIds = filteredShowtimes.map((show) => String(show.id));
  const currentAvailabilityLabel = !availability.publicVisibility ? "Hidden" : availability.announcementAt && new Date(availability.announcementAt) > new Date() ? "Hidden until announcement" : !availability.manualBookingEnabled || (availability.bookingClosesAt && new Date(availability.bookingClosesAt) <= new Date()) ? "Booking closed" : availability.bookingOpensAt && new Date(availability.bookingOpensAt) > new Date() ? "Announced / coming soon" : "Booking open";

  useEffect(() => {
    if (!hasUnsubmittedSchedule) return undefined;
    const warnBeforeLeave = (event) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warnBeforeLeave);
    return () => window.removeEventListener("beforeunload", warnBeforeLeave);
  }, [hasUnsubmittedSchedule]);

  function applyShowtimeSelection(ids, checked) {
    const selectedIds = new Set(ids.map(String));
    setSelectedShowtimeIds((current) => {
      const next = new Set(current);
      if (checked) for (const id of selectedIds) next.add(id);
      else for (const id of selectedIds) next.delete(id);
      return [...next];
    });
  }

  function toggleShowtimeExpand(id, level) {
    const setter = level === "cinema" ? setExpandedShowtimeCinemas : setExpandedShowtimeScreens;
    setter((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  function toggleCinema(cinema) {
    const id = String(cinema.id);
    const screenIds = cinema.auditoriums.map((item) => String(item.auditorium_id));
    const current = selectedAuditoriumIdsByCinema[id] || [];
    const selected = screenIds.length > 0 && screenIds.every((screenId) => current.includes(screenId));
    const next = selected ? [] : screenIds;
    setSelectedCinemaIds((items) => next.length ? [...new Set([...items, id])] : items.filter((value) => value !== id));
    setSelectedAuditoriumIdsByCinema((items) => ({ ...items, [id]: next }));
    if (next.length) {
      setPricesByAuditorium((items) => {
        const result = { ...items };
        for (const auditorium of cinema.auditoriums) { const screenId = String(auditorium.auditorium_id); if (!result[screenId]) result[screenId] = defaultSeatPrices(auditorium.screen_type, auditorium.auditorium_name, auditorium.categories); }
        return result;
      });
      setSelectedTimesByAuditorium((items) => {
        const result = { ...items };
        for (const auditorium of cinema.auditoriums) { const screenId = String(auditorium.auditorium_id); if (!result[screenId]) result[screenId] = suggestedTimesByAuditorium[screenId] || []; }
        return result;
      });
    }
  }

  function setAllScreensSelected(checked) {
    if (!checked) {
      setSelectedCinemaIds([]);
      setSelectedAuditoriumIdsByCinema({});
      return;
    }
    const selectedByCinema = Object.fromEntries(data.cinemas.map((cinema) => [String(cinema.id), cinema.auditoriums.map((screen) => String(screen.auditorium_id))]));
    const allScreens = data.cinemas.flatMap((cinema) => cinema.auditoriums);
    setSelectedCinemaIds(data.cinemas.filter((cinema) => cinema.auditoriums.length).map((cinema) => String(cinema.id)));
    setSelectedAuditoriumIdsByCinema(selectedByCinema);
    setPricesByAuditorium((current) => {
      const next = { ...current };
      for (const screen of allScreens) {
        const id = String(screen.auditorium_id);
        if (!next[id]) next[id] = defaultSeatPrices(screen.screen_type, screen.auditorium_name, screen.categories);
      }
      return next;
    });
    setSelectedTimesByAuditorium((current) => {
      const next = { ...current };
      for (const screen of allScreens) {
        const id = String(screen.auditorium_id);
        if (!next[id]) next[id] = suggestedTimesByAuditorium[id] || [];
      }
      return next;
    });
  }

  function toggleAuditorium(cinemaId, auditorium) {
    const id = String(auditorium.auditorium_id);
    const current = selectedAuditoriumIdsByCinema[cinemaId] || [];
    const selected = current.includes(id);
    const next = selected ? current.filter((value) => value !== id) : [...current, id];
    setSelectedAuditoriumIdsByCinema((items) => {
      return { ...items, [cinemaId]: next };
    });
    setSelectedCinemaIds((items) => next.length ? [...new Set([...items, cinemaId])] : items.filter((value) => value !== cinemaId));
    setPricesByAuditorium((current) => current[id] ? current : ({ ...current, [id]: defaultSeatPrices(auditorium.screen_type, auditorium.auditorium_name, auditorium.categories) }));
    setSelectedTimesByAuditorium((current) => current[id] ? current : ({ ...current, [id]: suggestedTimesByAuditorium[id] || [] }));
  }

  function updateScreenPrice(auditoriumId, priceType, value) {
    const id = String(auditoriumId);
    const screen = auditoriumsById.get(id);
    const fallback = defaultSeatPrices(screen?.screen_type, screen?.auditorium_name, screen?.categories);
    setPricesByAuditorium((current) => ({ ...current, [id]: { ...(current[id] || fallback), [priceType]: value } }));
  }

  function addDate() {
    if (!dateToAdd) return;
    if (selectedDates.includes(dateToAdd)) { setError("That show date is already selected."); return; }
    setError("");
    setSelectedDates((current) => [...current, dateToAdd].sort());
  }

  function removeDate(date) {
    setSelectedDates((current) => current.filter((value) => value !== date));
  }

  function addDateRange() {
    if (!rangeStart || !rangeEnd || rangeStart > rangeEnd) { setError("Choose a valid start and end date for the range."); return; }
    const additions = [];
    const cursor = new Date(`${rangeStart}T12:00:00`);
    const last = new Date(`${rangeEnd}T12:00:00`);
    while (cursor <= last) { const value = localDateValue(cursor); if (value >= localDateValue(new Date()) && !excludedRangeDates.includes(value)) additions.push(value); cursor.setDate(cursor.getDate() + 1); }
    setSelectedDates((current) => [...new Set([...current, ...additions])].sort());
    setError("");
  }

  function addCalendarMonth() {
    if (!/^\d{4}-\d{2}$/.test(monthToAdd)) { setError("Choose a month first."); return; }
    const [year, month] = monthToAdd.split("-").map(Number);
    const days = new Date(year, month, 0).getDate();
    const additions = Array.from({ length: days }, (_, index) => localDateValue(new Date(year, month - 1, index + 1, 12))).filter((value) => value >= localDateValue(new Date()) && !excludedRangeDates.includes(value));
    setSelectedDates((current) => [...new Set([...current, ...additions])].sort());
    setError("");
  }

  function addExcludedDate() {
    if (!excludeDateDraft) return;
    setExcludedRangeDates((current) => [...new Set([...current, excludeDateDraft])].sort());
    setSelectedDates((current) => current.filter((date) => date !== excludeDateDraft));
    setExcludeDateDraft("");
  }

  function addNextSevenDates() {
    if (!dateToAdd) return;
    const base = new Date(`${dateToAdd}T12:00:00`);
    const additions = [];
    for (let offset = 0; offset < 7; offset++) {
      const date = new Date(base);
      date.setDate(base.getDate() + offset);
      const value = localDateValue(date);
      if (!excludedRangeDates.includes(value)) additions.push(value);
    }
    setSelectedDates((current) => [...new Set([...current, ...additions])].sort());
    setError("");
  }

  function toggleTime(auditoriumId, time) {
    setSelectedTimesByAuditorium((current) => {
      const selected = current[auditoriumId] || [];
      return { ...current, [auditoriumId]: selected.includes(time) ? selected.filter((value) => value !== time) : [...selected, time].sort() };
    });
  }

  function addCustomTime(auditoriumId) {
    const time = customTimeDraftsByAuditorium[auditoriumId] || "";
    if (!time || (selectedDates.length && selectedDates.every((date) => isPastTime(date, time)))) return;
    const suggestions = suggestedTimesByAuditorium[auditoriumId] || [];
    if (!suggestions.includes(time) && !(customTimesByAuditorium[auditoriumId] || []).includes(time)) {
      setCustomTimesByAuditorium((current) => ({ ...current, [auditoriumId]: [...(current[auditoriumId] || []), time].sort() }));
    }
    setSelectedTimesByAuditorium((current) => ({ ...current, [auditoriumId]: current[auditoriumId]?.includes(time) ? current[auditoriumId] : [...(current[auditoriumId] || []), time].sort() }));
    setCustomTimeDraftsByAuditorium((current) => ({ ...current, [auditoriumId]: "" }));
  }

  async function changeStatus(show, status) {
    if (status === "cancelled" && !window.confirm("Cancel this showtime? Existing bookings will be cancelled and marked for refund.")) return;
    setError(""); setMessage("");
    const response = await fetch(`/api/admin/showtimes/${show.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) { setError(result.message || "Could not update showtime."); return; }
    setMessage(`Showtime ${status}.`);
    await load();
  }

  async function removeMovieScreenings() {
    setBulkError(""); setBulkMessage("");
    const movie = removalMovies.find((item) => String(item.id) === removalMovieId);
    if (!movie) { setBulkError("Choose a movie first."); return; }
    if (removalScope === "selected" && !removalCinemaIds.length) { setBulkError("Select at least one cinema."); return; }
    const scopeLabel = removalScope === "all" ? "all cinemas" : removalCinemas.filter((cinema) => removalCinemaIds.includes(String(cinema.id))).map((cinema) => cinema.name).join(", ");
    if (!window.confirm(`Remove all future scheduled screenings of “${movie.title}” from ${scopeLabel}? Existing paid bookings will be cancelled and marked for refund.`)) return;
    setRemoving(true);
    try {
      const response = await fetch("/api/admin/showtimes/bulk-cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ movieId: Number(removalMovieId), mode: removalScope, cinemaIds: removalScope === "selected" ? removalCinemaIds.map(Number) : [] }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || "Could not remove the movie screenings.");
      setBulkMessage(`${result.cancelledCount} screening(s) removed.${result.skippedCount ? ` ${result.skippedCount} screening(s) were kept because they already have checked-in tickets.` : ""}`);
      await load();
    } catch (removeError) {
      setBulkError(removeError.message);
    } finally {
      setRemoving(false);
    }
  }

  async function applyBulkShowtimeAction(action) {
    setBulkManageError(""); setBulkManageMessage("");
    if (!selectedShowtimeIds.length) { setBulkManageError("Select one or more showtimes first."); return; }
    if (action === "cancel" && !window.confirm(`Cancel ${selectedShowtimeIds.length} selected future showtime(s)? Existing pending and paid bookings will be cancelled and refunds marked. Showtimes with checked-in tickets will be kept.`)) return;
    if (action === "availability" && bulkAvailabilityStatus === "keep" && !bulkUpdateWindows) { setBulkManageError("Choose an availability status or enable the detailed availability settings."); return; }
    const status = bulkAvailabilityStatus;
    const settings = {
      status: status === "keep" ? status : status,
      publicVisibility: status === "hidden" ? false : status === "keep" ? bulkPublicVisibility : true,
      manualBookingEnabled: status === "booking_closed" ? false : status === "keep" ? bulkManualBooking : true,
      announcementAt: status === "booking_open" ? null : bulkAnnouncementAt || null,
      bookingOpensAt: status === "booking_open" || status === "booking_closed" ? null : bulkBookingOpensAt || null,
      bookingClosesAt: status === "booking_open" ? null : bulkBookingClosesAt || null,
    };
    setBulkApplying(true);
    try {
      const response = await fetch("/api/admin/showtimes/bulk", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, showtimeIds: selectedShowtimeIds.map(Number), availability: settings }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || "Could not update the selected showtimes.");
      setBulkManageMessage(action === "cancel" ? `${result.cancelledCount} showtime(s) cancelled.${result.skippedCount ? ` ${result.skippedCount} were kept because they had checked-in tickets or had already started.` : ""}` : `${result.updatedCount} showtime(s) updated.${result.skippedCount ? ` ${result.skippedCount} past or inactive showtime(s) were skipped.` : ""}`);
      setSelectedShowtimeIds([]);
      await load();
    } catch (cause) { setBulkManageError(cause.message); }
    finally { setBulkApplying(false); }
  }

  function buildCurrentScheduleGroup() {
    if (!selectedCinemaIds.length) { setError("Select at least one cinema."); return; }
    if (!selectedDates.length) { setError("Add at least one show date."); return; }
    if (selectedCinemaIds.some((cinemaId) => !(selectedAuditoriumIdsByCinema[cinemaId] || []).length)) { setError("Select at least one screen for each selected cinema."); return; }
    if (selectedScreenIds.some((auditoriumId) => !(selectedTimesByAuditorium[auditoriumId] || []).length)) { setError("Select at least one showtime for each selected screen."); return; }
    const selectedScreens = selectedCinemaIds.flatMap((cinemaId) => selectedAuditoriumIdsByCinema[cinemaId] || []);
    const hasInvalidPrice = selectedScreens.some((auditoriumId) => {
      const auditorium = auditoriumsById.get(String(auditoriumId));
      const categories = categoriesForScreen(auditorium?.screen_type, auditorium?.auditorium_name, auditorium?.categories);
      const prices = pricesByAuditorium[auditoriumId] || defaultSeatPrices(auditorium?.screen_type, auditorium?.auditorium_name, auditorium?.categories);
      return categories.some((category) => !Number.isSafeInteger(Number(prices[category.name])) || Number(prices[category.name]) <= 0 || Number(prices[category.name]) > 100000000);
    });
    if (hasInvalidPrice) { setError("Enter a valid positive whole-number seat price for every selected screen."); return; }
    const schedules = selectedCinemaIds.flatMap((cinemaId) => (selectedAuditoriumIdsByCinema[cinemaId] || []).map((auditoriumId) => ({
      cinemaId: Number(cinemaId),
      auditoriumId: Number(auditoriumId),
      prices: pricesByAuditorium[auditoriumId] || defaultSeatPrices(auditoriumsById.get(String(auditoriumId))?.screen_type, auditoriumsById.get(String(auditoriumId))?.auditorium_name, auditoriumsById.get(String(auditoriumId))?.categories),
      startAts: selectedDates.flatMap((date) => selectedTimesByAuditorium[auditoriumId].map((time) => `${date}T${time}`)),
      availability: { ...availability },
    })));
    return { id: crypto.randomUUID(), dates: [...selectedDates], cinemaCount: selectedCinemaIds.length, schedules, slotCount: schedules.reduce((sum, item) => sum + item.startAts.length, 0), availability: { ...availability } };
  }

  function queueCurrentScheduleGroup() {
    setError(""); setMessage("");
    if (!form.movieId) { setError("Choose a movie before adding a schedule group."); return; }
    const group = buildCurrentScheduleGroup();
    if (!group) return;
    setScheduleGroups((current) => [...current, group]);
    setSelectedDates([]); setSelectedCinemaIds([]); setSelectedAuditoriumIdsByCinema({});
    setMessage(`Added a schedule group for ${group.dates.length} date(s) and ${group.slotCount} screening slot(s). Configure another group or create the queued schedules.`);
  }

  async function submit(event) {
    event.preventDefault(); setError(""); setMessage("");
    if (!form.movieId) { setError("Choose a movie first."); return; }
    const groups = [...scheduleGroups];
    if (selectedDates.length || selectedCinemaIds.length) {
      const activeGroup = buildCurrentScheduleGroup();
      if (!activeGroup) return;
      groups.push(activeGroup);
    }
    if (!groups.length) { setError("Add a schedule group or select dates, cinemas, screens, and times."); return; }
    const schedules = groups.flatMap((group) => group.schedules);
    setSaving(true);
    try {
      const response = await fetch("/api/admin/showtimes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ movieId: Number(form.movieId), schedules }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || "Could not create showtimes.");
      const skippedCount = Number(result.skippedCount || 0);
      setMessage(`${result.created} showtime(s) created across ${result.cinemaCount} cinema(s).${skippedCount ? ` ${skippedCount} slot(s) skipped because the screen is already booked or the time has passed.` : ""}`);
      setScheduleGroups([]); setSelectedDates([]); setSelectedCinemaIds([]); setSelectedAuditoriumIdsByCinema({});
      await load();
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setSaving(false);
    }
  }

  return <>
    <section className="admin-panel">
      <h2>Schedule screenings</h2>
      <p className="admin-note">Choose one movie and multiple cinemas. Each screen has its own seat prices and suggested showtimes across every selected date.</p>
      <form className="admin-form showtime-admin-form" onSubmit={submit}>
        <label>Movie
          <select required disabled={scheduleGroups.length > 0} value={form.movieId} onChange={(event) => setForm({ ...form, movieId: event.target.value })}>
            <option value="">Select movie</option>
            {data.movies.map((movie) => <option key={movie.id} value={movie.id}>{movie.title}</option>)}
          </select>
          {scheduleGroups.length > 0 && <small className="showtime-runtime-note">Queued groups share this movie. Clear the queue to choose a different movie.</small>}
          {selectedMovie && <small className="showtime-runtime-note">Runtime: {Math.floor(runtime / 60)}h {runtime % 60}m. Screening end times update automatically.</small>}
        </label>
        <fieldset className="show-date-fieldset form-full">
          <legend>Show dates</legend>
          <p className="schedule-field-help">Add as many dates as you need. Each screen&apos;s selected times will be scheduled on every selected date.</p>
          <div className="show-date-controls">
            <label>Add a date<input type="date" min={localDateValue(new Date())} value={dateToAdd} onChange={(event) => setDateToAdd(event.target.value)} /></label>
            <button className="button button-small" type="button" disabled={!dateToAdd} onClick={addDate}>Add date</button>
            <button className="button button-small button-outline" type="button" disabled={!dateToAdd} onClick={addNextSevenDates}>Add next 7 days</button>
            <label>Month<input type="month" value={monthToAdd} onChange={(event) => setMonthToAdd(event.target.value)} /></label><button className="button button-small button-outline" type="button" onClick={addCalendarMonth}>Add month</button>
          </div>
          <div className="show-date-range-controls"><label>Range start<input type="date" min={localDateValue(new Date())} value={rangeStart} onChange={(event) => setRangeStart(event.target.value)} /></label><label>Range end<input type="date" min={rangeStart || localDateValue(new Date())} value={rangeEnd} onChange={(event) => setRangeEnd(event.target.value)} /></label><button className="button button-small" type="button" onClick={addDateRange}>Add date range</button><label>Exclude date<input type="date" min={localDateValue(new Date())} value={excludeDateDraft} onChange={(event) => setExcludeDateDraft(event.target.value)} /></label><button className="button button-small button-outline" type="button" onClick={addExcludedDate} disabled={!excludeDateDraft}>Exclude date</button></div>
          {excludedRangeDates.length > 0 && <div className="excluded-show-dates"><strong>Excluded from added ranges/months:</strong>{excludedRangeDates.map((date) => <span key={date}>{showDateLabel(date)}<button type="button" onClick={() => setExcludedRangeDates((current) => current.filter((value) => value !== date))} aria-label={`Remove ${showDateLabel(date)} from exclusions`}>×</button></span>)}</div>}
          <div className="selected-show-dates" aria-label="Selected show dates">
            {selectedDates.map((date) => <span className="selected-show-date" key={date}>{showDateLabel(date)}<button type="button" aria-label={`Remove ${showDateLabel(date)}`} onClick={() => removeDate(date)}>×</button></span>)}
            {!selectedDates.length && <span className="no-show-dates">No dates selected yet.</span>}
          </div>
          <div className="show-date-footer"><p className="schedule-selection-count">{selectedDates.length} date(s) selected</p><button className="button button-small button-quiet" type="button" disabled={!selectedDates.length} onClick={() => setSelectedDates([])}>Deselect all dates</button></div>
        </fieldset>

        <fieldset className="showtime-availability-fieldset form-full"><legend>Visibility and booking</legend><p className="schedule-field-help">These settings apply to this schedule group. Public visibility and booking availability are controlled separately.</p><div className="showtime-availability-controls"><label><span>Public visibility</span><select value={availability.publicVisibility ? "public" : "hidden"} onChange={(event) => setAvailability((current) => ({ ...current, publicVisibility: event.target.value === "public" }))}><option value="public">Visible to customers</option><option value="hidden">Hidden</option></select></label><label><span>Manual booking</span><select value={availability.manualBookingEnabled ? "enabled" : "disabled"} onChange={(event) => setAvailability((current) => ({ ...current, manualBookingEnabled: event.target.value === "enabled" }))}><option value="enabled">Enabled</option><option value="disabled">Disabled</option></select></label><label>Announcement date/time<input type="datetime-local" value={availability.announcementAt} onChange={(event) => setAvailability((current) => ({ ...current, announcementAt: event.target.value }))} /></label><label>Booking opens<input type="datetime-local" value={availability.bookingOpensAt} onChange={(event) => setAvailability((current) => ({ ...current, bookingOpensAt: event.target.value }))} /></label><label>Booking closes<input type="datetime-local" value={availability.bookingClosesAt} onChange={(event) => setAvailability((current) => ({ ...current, bookingClosesAt: event.target.value }))} /></label></div><p className="schedule-selection-count">Current preview status: <strong>{currentAvailabilityLabel}</strong></p></fieldset>

        {scheduleGroups.length > 0 && <section className="schedule-group-queue form-full"><div><strong>Queued schedule groups ({scheduleGroups.length})</strong><p className="schedule-field-help">Each group can use its own dates, cinemas, screens, showtimes, and booking settings. Nothing is saved until you create the queued groups.</p></div><div className="schedule-group-list">{scheduleGroups.map((group, index) => <article key={group.id}><strong>Group {index + 1}</strong><span>{group.dates.length} date(s): {group.dates.map(showDateLabel).join(", ")}</span><span>{group.cinemaCount} cinema(s) · {group.schedules.length} screen(s) · {group.slotCount} slots · {group.availability.publicVisibility ? group.availability.manualBookingEnabled ? "Visible / booking enabled" : "Visible / booking closed" : "Hidden"}</span><div className="schedule-group-preview">{group.schedules.map((schedule) => { const cinema = data.cinemas.find((item) => String(item.id) === String(schedule.cinemaId)); const screen = cinema?.auditoriums.find((item) => String(item.auditorium_id) === String(schedule.auditoriumId)); return <span key={`${schedule.cinemaId}-${schedule.auditoriumId}`}>{cinema?.name || `Cinema ${schedule.cinemaId}`} · {screen?.auditorium_name || `Screen ${schedule.auditoriumId}`} · {schedule.startAts.map((startAt) => `${startAt.slice(0, 10)} ${timeLabel(startAt.slice(11, 16))}`).join(", ")}</span>; })}</div><button className="button button-small button-danger" type="button" onClick={() => setScheduleGroups((current) => current.filter((item) => item.id !== group.id))}>Remove group</button></article>)}</div><button className="button button-small button-quiet" type="button" onClick={() => { if (window.confirm("Clear all unsaved schedule groups?")) setScheduleGroups([]); }}>Clear queue</button></section>}

        <fieldset className="cinema-schedule-fieldset form-full">
          <legend>Cinemas and screens</legend>
          <p className="schedule-field-help">Select multiple cinemas and screens. Times from existing schedules are offered for convenience; add any time you need for each screen.</p>
          <div className="schedule-screen-toolbar"><strong>{selectedScreenIds.length} screen(s) selected</strong><button className="button button-small button-quiet" type="button" onClick={() => setAllScreensSelected(true)} disabled={!data.cinemas.some((cinema) => cinema.auditoriums.length)}>Select all screens</button><button className="button button-small button-quiet" type="button" onClick={() => setAllScreensSelected(false)} disabled={!selectedScreenIds.length}>Clear screen selection</button></div>
          <div className="cinema-schedule-list">
            {data.cinemas.map((cinema) => {
              const id = String(cinema.id);
              const selectedScreensForCinema = selectedAuditoriumIdsByCinema[id] || [];
              const checked = selectedScreensForCinema.length > 0;
              const cinemaScreenIds = cinema.auditoriums.map((item) => String(item.auditorium_id));
              return <article className={`cinema-schedule-item ${checked ? "selected" : ""}`} key={cinema.id}>
                <TriStateCheckbox className="cinema-schedule-check" ids={cinemaScreenIds} selectedIds={selectedScreensForCinema} onToggle={() => toggleCinema(cinema)} label={<><strong>{cinema.name}</strong><small>{cinema.city}</small></>} />
                {checked && <>
                  <div className="cinema-screen-selector">
                    <strong>Select screen(s)</strong>
                    <div className="cinema-screen-options">
                      {cinema.auditoriums.map((auditorium) => {
                        const auditoriumId = String(auditorium.auditorium_id);
                        const screenSelected = (selectedAuditoriumIdsByCinema[id] || []).includes(auditoriumId);
                        const preset = getScreenPreset(auditorium.screen_type, auditorium.auditorium_name);
                        const prices = pricesByAuditorium[auditoriumId] || defaultSeatPrices(auditorium.screen_type, auditorium.auditorium_name, auditorium.categories);
                        const suggestedTimes = suggestedTimesByAuditorium[auditoriumId] || [];
                        const customTimes = customTimesByAuditorium[auditoriumId] || [];
                        const selectedTimes = selectedTimesByAuditorium[auditoriumId] || [];
                        return <div className={`cinema-screen-item ${screenSelected ? "selected" : ""}`} key={auditoriumId}>
                          <label className="cinema-screen-choice">
                            <input type="checkbox" checked={screenSelected} onChange={() => toggleAuditorium(id, auditorium)} />
                            <span>{auditorium.auditorium_name} <small className="screen-type-tag">{auditorium.screen_type_name || preset.label}</small></span>
                          </label>
                          {screenSelected && <>
                            <div className="screen-price-editor">
                              <strong>{auditorium.auditorium_name} seat prices (THB)</strong>
                              <p className="screen-layout-note">Default seat layout: {preset.rows} rows × {preset.seatsPerRow} seats</p>
                              <div className="screen-price-grid">
                                {categoriesForScreen(auditorium.screen_type, auditorium.auditorium_name, auditorium.categories).map((category) => <label key={category.name}>{category.name}<input required type="number" min="1" step="1" value={prices[category.name] ?? category.price} onChange={(event) => updateScreenPrice(auditoriumId, category.name, event.target.value)} /></label>)}
                              </div>
                            </div>
                            <div className="screen-time-selection">
                              <strong>Times for {auditorium.auditorium_name}</strong>
                              <p className="schedule-field-help">Previously used times are shown below. Add any time; it applies only to this screen.</p>
                              {!suggestedTimes.length && !customTimes.length && <p className="screen-layout-note">No previous times for this screen. Add a time below.</p>}
                              <div className="showtime-preset-grid cinema-preset-grid">
                                {[...suggestedTimes, ...customTimes].sort().map((time) => {
                                  const pastDateCount = selectedDates.filter((date) => isPastTime(date, time)).length;
                                  const pastOnEveryDate = selectedDates.length > 0 && pastDateCount === selectedDates.length;
                                  return <button type="button" key={time} className={`showtime-preset ${selectedTimes.includes(time) ? "selected" : ""}`} aria-pressed={selectedTimes.includes(time)} disabled={pastOnEveryDate && !selectedTimes.includes(time)} onClick={() => toggleTime(auditoriumId, time)}>
                                    <strong>{timeLabel(time)}</strong><span>Ends {endTimeLabel(time, runtime)}</span>{!suggestedTimes.includes(time) && <small>Custom time</small>}{pastDateCount > 0 && <small>Past on {pastDateCount} date(s)</small>}
                                  </button>;
                                })}
                              </div>
                              <div className="custom-time-control"><label>Add time for {auditorium.auditorium_name}<input type="time" value={customTimeDraftsByAuditorium[auditoriumId] || ""} onChange={(event) => setCustomTimeDraftsByAuditorium((current) => ({ ...current, [auditoriumId]: event.target.value }))} /></label><button className="button button-small button-outline" type="button" disabled={!(customTimeDraftsByAuditorium[auditoriumId] || "") || (selectedDates.length > 0 && selectedDates.every((date) => isPastTime(date, customTimeDraftsByAuditorium[auditoriumId] || "00:00")))} onClick={() => addCustomTime(auditoriumId)}>Add time</button></div>
                              <p className="schedule-selection-count">{selectedTimes.length} time(s) selected for this screen</p>
                            </div>
                          </>}
                        </div>;
                      })}
                    </div>
                  </div>
                </>}
              </article>;
            })}
            {!data.cinemas.length && <p className="schedule-field-help">No active cinemas with screens are available.</p>}
          </div>
          <p className="schedule-selection-count">{selectedShowCount} screening(s) selected across {selectedDates.length} date(s). No batch screening limit.</p>
        </fieldset>

        <div className="showtime-submit-actions"><button className="button button-outline" type="button" disabled={saving} onClick={queueCurrentScheduleGroup}>Add current configuration as a schedule group</button><button className="button" disabled={saving}>{saving ? "Creating screenings…" : scheduleGroups.length ? `Create ${scheduleGroups.length} queued group(s)` : `Create ${selectedShowCount || "selected"} screening(s)`}</button></div>
      </form>
      {error && <div className="notice notice-error">{error}</div>}
      {message && <div className="notice notice-success">{message}</div>}
      <p className="admin-note">Each screen type creates its own default seat layout and price categories. You can adjust the THB prices for each selected screen before creating screenings.</p>
    </section>
    <section className="admin-panel admin-list-panel">
      <h2>Screenings</h2>
      <div className="bulk-showtime-removal">
        <div><strong>Remove a movie from screenings</strong><p className="admin-note">Cancel upcoming showtimes for one movie across all cinemas or only the cinemas you choose.</p></div>
        <label className="removal-movie-select">Movie
          <select value={removalMovieId} onChange={(event) => setRemovalMovieId(event.target.value)}><option value="">Select movie</option>{removalMovies.map((movie) => <option key={movie.id} value={movie.id}>{movie.title}</option>)}</select>
        </label>
        <div className="removal-scope-options">
          <label><input type="radio" name="removalScope" checked={removalScope === "all"} onChange={() => setRemovalScope("all")} /> All cinemas</label>
          <label><input type="radio" name="removalScope" checked={removalScope === "selected"} onChange={() => setRemovalScope("selected")} /> Selected cinemas</label>
        </div>
        {removalScope === "selected" && <div className="removal-cinema-list">{removalCinemas.map((cinema) => <label key={cinema.id}><input type="checkbox" checked={removalCinemaIds.includes(String(cinema.id))} onChange={(event) => setRemovalCinemaIds((current) => event.target.checked ? [...new Set([...current, String(cinema.id)])] : current.filter((id) => id !== String(cinema.id)))} /><span>{cinema.name}<small>{cinema.city}</small></span></label>)}</div>}
        <button className="button button-small button-danger" type="button" disabled={removing || !removalMovieId || (removalScope === "selected" && !removalCinemaIds.length)} onClick={removeMovieScreenings}>{removing ? "Removing…" : "Remove scheduled showtimes"}</button>
        {bulkError && <div className="notice notice-error">{bulkError}</div>}
        {bulkMessage && <div className="notice notice-success">{bulkMessage}</div>}
      </div>
      <div className="showtime-bulk-manager">
        <div className="showtime-bulk-filters"><label>Search cinemas, screens or movies<input type="search" value={showtimeSearch} onChange={(event) => setShowtimeSearch(event.target.value)} placeholder="Search schedule" /></label><label>Movie<select value={showtimeMovieFilter} onChange={(event) => setShowtimeMovieFilter(event.target.value)}><option value="">All movies</option>{removalMovies.map((movie) => <option key={movie.id} value={movie.id}>{movie.title}</option>)}</select></label><label>From date<input type="date" value={showtimeFromDate} onChange={(event) => setShowtimeFromDate(event.target.value)} /></label><label>To date<input type="date" value={showtimeToDate} onChange={(event) => setShowtimeToDate(event.target.value)} /></label></div>
        <div className="showtime-bulk-toolbar"><strong>{filteredShowtimes.length} matching · {selectedShowtimeIds.length} selected</strong><button className="button button-small button-quiet" type="button" onClick={() => applyShowtimeSelection(filteredShowtimeIds, true)} disabled={!filteredShowtimes.length}>Select all matching</button><button className="button button-small button-quiet" type="button" onClick={() => applyShowtimeSelection(filteredShowtimeIds, false)} disabled={!selectedShowtimeIds.length}>Deselect matching</button><button className="button button-small button-quiet" type="button" onClick={() => setSelectedShowtimeIds([])} disabled={!selectedShowtimeIds.length}>Clear selection</button><button className="button button-small button-outline" type="button" onClick={() => { setExpandedShowtimeCinemas(showtimeHierarchy.map((cinema) => cinema.id)); setExpandedShowtimeScreens(showtimeHierarchy.flatMap((cinema) => cinema.screens.map((screen) => screen.id))); }}>Expand all</button><button className="button button-small button-outline" type="button" onClick={() => { setExpandedShowtimeCinemas([]); setExpandedShowtimeScreens([]); }}>Collapse all</button></div>
        {selectedShowtimeIds.length > 0 && <section className="showtime-bulk-actions"><div className="showtime-bulk-preview"><strong>Preview: {selectedShowtimeIds.length} selected showtime(s)</strong><div>{data.showtimes.filter((show) => selectedShowtimeIds.includes(String(show.id))).slice(0, 20).map((show) => <span key={show.id}>{show.movie_title} · {show.cinema_name} / {show.auditorium_name} · {formatDateTime(show.start_at)}</span>)}{selectedShowtimeIds.length > 20 && <small>and {selectedShowtimeIds.length - 20} more</small>}</div></div><div className="showtime-bulk-action-controls"><label>Set availability<select value={bulkAvailabilityStatus} onChange={(event) => setBulkAvailabilityStatus(event.target.value)}><option value="booking_open">Booking open</option><option value="announced">Announced / coming soon</option><option value="booking_closed">Booking closed</option><option value="hidden">Hidden</option><option value="keep">Detailed settings</option></select></label><label>Announce at<input type="datetime-local" value={bulkAnnouncementAt} onChange={(event) => setBulkAnnouncementAt(event.target.value)} /></label><label>Bookings open at<input type="datetime-local" value={bulkBookingOpensAt} onChange={(event) => setBulkBookingOpensAt(event.target.value)} /></label><label>Bookings close at<input type="datetime-local" value={bulkBookingClosesAt} onChange={(event) => setBulkBookingClosesAt(event.target.value)} /></label>{bulkAvailabilityStatus === "keep" && <div className="showtime-bulk-toggles"><label><input type="checkbox" checked={bulkPublicVisibility} onChange={(event) => setBulkPublicVisibility(event.target.checked)} />Publicly visible</label><label><input type="checkbox" checked={bulkManualBooking} onChange={(event) => setBulkManualBooking(event.target.checked)} />Manual booking enabled</label><label><input type="checkbox" checked={bulkUpdateWindows} onChange={(event) => setBulkUpdateWindows(event.target.checked)} />Update dates and toggles above</label></div>}<button className="button button-small" type="button" disabled={bulkApplying} onClick={() => applyBulkShowtimeAction("availability")}>{bulkApplying ? "Applying…" : "Apply availability to selected"}</button><button className="button button-small button-danger" type="button" disabled={bulkApplying} onClick={() => applyBulkShowtimeAction("cancel")}>{bulkApplying ? "Applying…" : "Cancel selected showtimes"}</button></div></section>}
        {bulkManageError && <div className="notice notice-error">{bulkManageError}</div>}{bulkManageMessage && <div className="notice notice-success">{bulkManageMessage}</div>}
        <div className="showtime-hierarchy">{showtimeHierarchy.length ? showtimeHierarchy.map((cinema) => {
          const cinemaIds = cinema.screens.flatMap((screen) => screen.showtimes.map((show) => show.id));
          const cinemaExpanded = expandedShowtimeCinemas.includes(cinema.id);
          return <section className="showtime-hierarchy-cinema" key={cinema.id}><div className="showtime-hierarchy-heading"><TriStateCheckbox ids={cinemaIds} selectedIds={selectedShowtimeIds} onToggle={applyShowtimeSelection} label={<><strong>{cinema.name}</strong><small>{cinemaIds.length} matching showtime(s)</small></>} /><button className="button button-small button-quiet" type="button" aria-expanded={cinemaExpanded} onClick={() => toggleShowtimeExpand(cinema.id,"cinema")}>{cinemaExpanded ? "Collapse" : "Expand"}</button></div>{cinemaExpanded && cinema.screens.map((screen) => {
            const screenExpanded = expandedShowtimeScreens.includes(screen.id);
            const screenIds = screen.showtimes.map((show) => show.id);
            return <section className="showtime-hierarchy-screen" key={screen.id}><div className="showtime-hierarchy-heading"><TriStateCheckbox ids={screenIds} selectedIds={selectedShowtimeIds} onToggle={applyShowtimeSelection} label={<><strong>{screen.name}</strong><small>{screenIds.length} showtime(s)</small></>} /><button className="button button-small button-quiet" type="button" aria-expanded={screenExpanded} onClick={() => toggleShowtimeExpand(screen.id,"screen")}>{screenExpanded ? "Collapse" : "Expand"}</button></div>{screenExpanded && screen.showtimes.map((show) => <div className="showtime-hierarchy-row" key={show.id}><TriStateCheckbox ids={[show.id]} selectedIds={selectedShowtimeIds} onToggle={applyShowtimeSelection} label={<><span><strong>{show.movie_title}</strong><small>{formatDateTime(show.start_at)}</small></span><span className={`availability-tag status-${show.availability_status}`}>{show.availability_status?.replaceAll("_"," ")}</span><small>{show.seat_count} seats</small></>} /><button className="button button-small button-danger" type="button" onClick={() => changeStatus(show,"cancelled")}>Cancel</button></div>)}
            </section>;
          })}</section>;
        }) : <p className="empty-screenings-cell">No scheduled showtimes match these filters.</p>}</div>
      </div>
    </section>
  </>;
}


