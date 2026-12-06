"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { parseCinemaDateTime } from "@/lib/format";
import { getScreenPreset } from "@/lib/screen-presets";

function bangkokDateValue(date) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return values.year + "-" + values.month + "-" + values.day;
}

function getDefaultDate() {
  const today = bangkokDateValue(new Date());
  const [year, month, day] = today.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

function timeLabel(value) {
  const [hours, minutes] = value.split(":").map(Number);
  const time = new Date("2000-01-01T" + String(hours).padStart(2, "0") + ":" + String(minutes).padStart(2, "0") + ":00+07:00");
  return time.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone: "Asia/Bangkok" });
}

function isPastTime(date, time) {
  return new Date(date + "T" + time + ":00+07:00").getTime() <= Date.now();
}

function showDateLabel(value) {
  return new Date(value + "T12:00:00+07:00").toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Bangkok" });
}

function shortDateLabel(value) {
  return new Date(value + "T12:00:00+07:00").toLocaleDateString([], { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Bangkok" });
}

function isFutureShow(show) {
  return (parseCinemaDateTime(show.start_at)?.getTime() ?? 0) > Date.now();
}

function showAvailability(show) {
  const now = Date.now();
  const timestamp = (value) => parseCinemaDateTime(value)?.getTime() ?? null;
  if (Number(show.public_visibility) === 0 || (timestamp(show.announcement_at) && timestamp(show.announcement_at) > now)) return "hidden";
  if (Number(show.manual_booking_enabled) === 0 || (timestamp(show.booking_closes_at) && timestamp(show.booking_closes_at) <= now) || (timestamp(show.booking_opens_at) && timestamp(show.booking_opens_at) > now)) return "booking_closed";
  return "booking_open";
}

function availabilityLabel(status) {
  return ({ booking_open: "Bookable", booking_closed: "Booking closed", hidden: "Hidden" })[status] || "Hidden";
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
  const defaultDate = getDefaultDate();
  const [data, setData] = useState({ movies: [], cinemas: [], showtimes: [] });
  const [form, setForm] = useState({ movieId: "" });
  const [rangeStart, setRangeStart] = useState(defaultDate);
  const [rangeEnd, setRangeEnd] = useState(defaultDate);
  const [selectedDates, setSelectedDates] = useState([defaultDate]);
  const [selectedCinemaIds, setSelectedCinemaIds] = useState([]);
  const [selectedAuditoriumIdsByCinema, setSelectedAuditoriumIdsByCinema] = useState({});
  const [expandedCinemaIds, setExpandedCinemaIds] = useState([]);
  const [pricesByAuditorium, setPricesByAuditorium] = useState({});
  const [selectedTimesByAuditorium, setSelectedTimesByAuditorium] = useState({});
  const [customTimesByAuditorium, setCustomTimesByAuditorium] = useState({});
  const [customTimeDraftsByAuditorium, setCustomTimeDraftsByAuditorium] = useState({});
  const [timeDraftsByShowtime, setTimeDraftsByShowtime] = useState({});
  const [availabilityMode, setAvailabilityMode] = useState("bookable");
  const [formError, setFormError] = useState("");
  const [formMessage, setFormMessage] = useState("");
  const [manageError, setManageError] = useState("");
  const [manageMessage, setManageMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [managementBusy, setManagementBusy] = useState(false);
  const [showtimeSearch, setShowtimeSearch] = useState("");
  const [showtimeMovieFilter, setShowtimeMovieFilter] = useState("");
  const [showtimeStatusFilter, setShowtimeStatusFilter] = useState("all");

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
    return result;
  }

  useEffect(() => {
    let active = true;
    fetch("/api/admin/showtimes").then(async (response) => {
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || "Could not load showtimes.");
      return result;
    }).then((result) => { if (active) setData(result); }).catch((cause) => { if (active) setManageError(cause.message); });
    return () => { active = false; };
  }, []);

  const selectedMovie = useMemo(() => data.movies.find((movie) => String(movie.id) === form.movieId), [data.movies, form.movieId]);
  const auditoriumsById = useMemo(() => new Map(data.cinemas.flatMap((cinema) => cinema.auditoriums).map((screen) => [String(screen.auditorium_id), screen])), [data.cinemas]);
  const managementMovies = useMemo(() => {
    const options = new Map(data.movies.map((movie) => [String(movie.id), { id: movie.id, title: movie.title }]));
    for (const show of data.showtimes) if (!options.has(String(show.movie_id))) options.set(String(show.movie_id), { id: show.movie_id, title: show.movie_title });
    return [...options.values()].sort((a, b) => a.title.localeCompare(b.title));
  }, [data.movies, data.showtimes]);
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
  const selectedCinemaCount = selectedCinemaIds.filter((cinemaId) => (selectedAuditoriumIdsByCinema[cinemaId] || []).length > 0).length;
  const generatedShowtimeCount = selectedDates.reduce((dateTotal, date) => dateTotal + selectedScreenIds.reduce((screenTotal, auditoriumId) => {
    const times = selectedTimesByAuditorium[auditoriumId] || [];
    return screenTotal + times.filter((time) => time && !isPastTime(date, time)).length;
  }, 0), 0);

  const effectiveMovieFilter = showtimeMovieFilter || String(managementMovies[0]?.id || "");
  const activeManagementMovie = managementMovies.find((movie) => String(movie.id) === effectiveMovieFilter);
  const activeMovieShowtimes = useMemo(() => data.showtimes.filter((show) => String(show.movie_id) === effectiveMovieFilter), [data.showtimes, effectiveMovieFilter]);
  const overviewSummary = useMemo(() => ({
    dates: new Set(activeMovieShowtimes.map((show) => String(show.start_at || "").slice(0, 10))).size,
    showtimes: activeMovieShowtimes.length,
    cinemas: new Set(activeMovieShowtimes.map((show) => String(show.cinema_id))).size,
    reservations: activeMovieShowtimes.reduce((total, show) => total + Number(show.reservation_count || 0), 0),
  }), [activeMovieShowtimes]);

  const filteredShowtimes = useMemo(() => {
    const query = showtimeSearch.trim().toLocaleLowerCase();
    return activeMovieShowtimes.filter((show) => {
      const status = showAvailability(show);
      return (showtimeStatusFilter === "all" || status === showtimeStatusFilter)
        && (!query || [show.cinema_name, show.auditorium_name, show.start_at].some((value) => String(value || "").toLocaleLowerCase().includes(query)));
    });
  }, [activeMovieShowtimes, showtimeSearch, showtimeStatusFilter]);

  const screeningRows = useMemo(() => {
    const groups = new Map();
    for (const show of filteredShowtimes) {
      const date = String(show.start_at || "").slice(0, 10);
      const status = showAvailability(show);
      const key = [date, show.cinema_id, show.auditorium_id, status].join("|");
      if (!groups.has(key)) groups.set(key, { id: key, date, cinema: show.cinema_name, screen: show.auditorium_name, status, showtimes: [] });
      groups.get(key).showtimes.push(show);
    }
    return [...groups.values()].map((group) => ({ ...group, showtimes: group.showtimes.sort((a, b) => String(a.start_at).localeCompare(String(b.start_at))) }))
      .sort((a, b) => a.date.localeCompare(b.date) || a.cinema.localeCompare(b.cinema) || a.screen.localeCompare(b.screen));
  }, [filteredShowtimes]);

  function initializeScreens(screens) {
    setPricesByAuditorium((current) => {
      const next = { ...current };
      for (const screen of screens) {
        const id = String(screen.auditorium_id);
        if (!next[id]) next[id] = defaultSeatPrices(screen.screen_type, screen.auditorium_name, screen.categories);
      }
      return next;
    });
    setSelectedTimesByAuditorium((current) => {
      const next = { ...current };
      for (const screen of screens) {
        const id = String(screen.auditorium_id);
        if (!next[id]) next[id] = suggestedTimesByAuditorium[id] || [];
      }
      return next;
    });
  }

  function toggleCinema(cinema) {
    const id = String(cinema.id);
    const screenIds = cinema.auditoriums.map((screen) => String(screen.auditorium_id));
    const selected = selectedAuditoriumIdsByCinema[id] || [];
    const allSelected = screenIds.length > 0 && screenIds.every((screenId) => selected.includes(screenId));
    const next = allSelected ? [] : screenIds;
    setSelectedCinemaIds((current) => next.length ? [...new Set([...current, id])] : current.filter((value) => value !== id));
    setSelectedAuditoriumIdsByCinema((current) => ({ ...current, [id]: next }));
    if (next.length) initializeScreens(cinema.auditoriums);
  }

  function selectAllScreens() {
    const screens = data.cinemas.flatMap((cinema) => cinema.auditoriums);
    const selectedByCinema = Object.fromEntries(data.cinemas.map((cinema) => [String(cinema.id), cinema.auditoriums.map((screen) => String(screen.auditorium_id))]));
    setSelectedCinemaIds(data.cinemas.filter((cinema) => cinema.auditoriums.length).map((cinema) => String(cinema.id)));
    setSelectedAuditoriumIdsByCinema(selectedByCinema);
    initializeScreens(screens);
  }

  function toggleAuditorium(cinemaId, auditorium) {
    const id = String(auditorium.auditorium_id);
    const current = selectedAuditoriumIdsByCinema[cinemaId] || [];
    const next = current.includes(id) ? current.filter((value) => value !== id) : [...current, id];
    setSelectedAuditoriumIdsByCinema((items) => ({ ...items, [cinemaId]: next }));
    setSelectedCinemaIds((items) => next.length ? [...new Set([...items, cinemaId])] : items.filter((value) => value !== cinemaId));
    initializeScreens([auditorium]);
  }

  function updateScreenPrice(auditoriumId, priceType, value) {
    const id = String(auditoriumId);
    const screen = auditoriumsById.get(id);
    const fallback = defaultSeatPrices(screen?.screen_type, screen?.auditorium_name, screen?.categories);
    setPricesByAuditorium((current) => ({ ...current, [id]: { ...(current[id] || fallback), [priceType]: value } }));
  }

  function addDateRange() {
    if (!rangeStart || !rangeEnd || rangeStart > rangeEnd) {
      setFormError("Choose a valid start and end date.");
      return;
    }
    const today = bangkokDateValue(new Date());
    if (rangeStart < today) {
      setFormError("Choose a date from today onward.");
      return;
    }
    const [startYear, startMonth, startDay] = rangeStart.split("-").map(Number);
    const [endYear, endMonth, endDay] = rangeEnd.split("-").map(Number);
    const start = Date.UTC(startYear, startMonth - 1, startDay);
    const end = Date.UTC(endYear, endMonth - 1, endDay);
    const additions = [];
    for (let day = start; day <= end; day += 86_400_000) additions.push(new Date(day).toISOString().slice(0, 10));
    setSelectedDates((current) => [...new Set([...current, ...additions])].sort());
    setFormError("");
    setFormMessage("");
  }

  function removeDate(date) {
    setSelectedDates((current) => current.filter((value) => value !== date));
  }

  function toggleTime(auditoriumId, time) {
    setSelectedTimesByAuditorium((current) => {
      const selected = current[auditoriumId] || [];
      return { ...current, [auditoriumId]: selected.includes(time) ? selected.filter((value) => value !== time) : [...new Set([...selected, time])].sort() };
    });
  }

  function updateSelectedTime(auditoriumId, oldTime, newTime) {
    if (!newTime) return;
    const current = selectedTimesByAuditorium[auditoriumId] || [];
    if (newTime !== oldTime && current.includes(newTime)) {
      setFormError("That time is already selected for this screen.");
      return;
    }
    setSelectedTimesByAuditorium((items) => ({ ...items, [auditoriumId]: (items[auditoriumId] || []).map((time) => time === oldTime ? newTime : time).sort() }));
    setFormError("");
  }

  function removeSelectedTime(auditoriumId, time) {
    setSelectedTimesByAuditorium((current) => ({ ...current, [auditoriumId]: (current[auditoriumId] || []).filter((value) => value !== time) }));
  }

  function addCustomTime(auditoriumId) {
    const time = customTimeDraftsByAuditorium[auditoriumId] || "";
    if (!time) return;
    if (selectedDates.length && selectedDates.every((date) => isPastTime(date, time))) {
      setFormError("That time has already passed on every selected date.");
      return;
    }
    setCustomTimesByAuditorium((current) => ({ ...current, [auditoriumId]: [...new Set([...(current[auditoriumId] || []), time])].sort() }));
    setSelectedTimesByAuditorium((current) => ({ ...current, [auditoriumId]: [...new Set([...(current[auditoriumId] || []), time])].sort() }));
    setCustomTimeDraftsByAuditorium((current) => ({ ...current, [auditoriumId]: "" }));
    setFormError("");
  }

  async function submit(event) {
    event.preventDefault();
    setFormError("");
    setFormMessage("");
    if (!form.movieId) { setFormError("Choose a movie."); return; }
    if (!selectedDates.length) { setFormError("Add at least one screening date."); return; }
    if (!selectedScreenIds.length) { setFormError("Select at least one screen."); return; }

    const scheduleDrafts = selectedCinemaIds.flatMap((cinemaId) => (selectedAuditoriumIdsByCinema[cinemaId] || []).map((auditoriumId) => {
      const auditorium = auditoriumsById.get(String(auditoriumId));
      const categories = categoriesForScreen(auditorium?.screen_type, auditorium?.auditorium_name, auditorium?.categories);
      const prices = pricesByAuditorium[auditoriumId] || defaultSeatPrices(auditorium?.screen_type, auditorium?.auditorium_name, auditorium?.categories);
      const startAts = selectedDates.flatMap((date) => (selectedTimesByAuditorium[auditoriumId] || [])
        .filter((time) => time && !isPastTime(date, time))
        .map((time) => date + "T" + time));
      return {
        cinemaId: Number(cinemaId),
        auditoriumId: Number(auditoriumId),
        prices,
        startAts,
        availability: {
          publicVisibility: availabilityMode === "bookable",
          manualBookingEnabled: availabilityMode === "bookable",
          announcementAt: null,
          bookingOpensAt: null,
          bookingClosesAt: null,
        },
        invalidPrices: categories.some((category) => !Number.isSafeInteger(Number(prices[category.name])) || Number(prices[category.name]) <= 0 || Number(prices[category.name]) > 100000000),
      };
    }));

    if (scheduleDrafts.some((schedule) => !schedule.startAts.length)) { setFormError("Select at least one future showtime for every selected screen."); return; }
    const schedules = scheduleDrafts;
    if (schedules.some((schedule) => schedule.invalidPrices)) { setFormError("Enter a positive whole-number price for every seat category on each selected screen."); return; }
    if (!schedules.length) { setFormError("No future showtimes are selected. Choose a later date or time."); return; }

    const payload = schedules.map((schedule) => {
      const cleanSchedule = { ...schedule };
      delete cleanSchedule.invalidPrices;
      return cleanSchedule;
    });
    setSaving(true);
    try {
      const response = await fetch("/api/admin/showtimes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ movieId: Number(form.movieId), schedules: payload }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || "Could not create showtimes.");
      setFormMessage(result.created + " showtime(s) created across " + result.cinemaCount + " cinema(s)." + (result.skippedCount ? " " + result.skippedCount + " unavailable time(s) were skipped." : ""));
      setSelectedDates([]);
      setSelectedCinemaIds([]);
      setSelectedAuditoriumIdsByCinema({});
      setShowtimeMovieFilter(String(form.movieId));
      await load();
    } catch (cause) {
      setFormError(cause.message);
    } finally {
      setSaving(false);
    }
  }

  async function applyShowtimeAction(showtimeIds, action, options = {}) {
    const ids = [...new Set(showtimeIds.map(Number))];
    if (!ids.length) return;
    if (action === "cancel" && !window.confirm("Cancel " + ids.length + " screening(s)? Existing reservations will enter the cancellation and refund workflow. Screenings with checked-in tickets will be kept.")) return;
    setManageError("");
    setManageMessage("");
    setManagementBusy(true);
    let body;
    if (action === "booking_open" || action === "booking_closed") {
      body = { action: "availability", showtimeIds: ids, availability: { status: action } };
    } else if (action === "show" || action === "hide") {
      body = { action: "visibility", showtimeIds: ids, visible: action === "show" };
    } else if (action === "move_time") {
      body = { action: "edit_time", showtimeIds: ids, newTime: options.newTime };
    } else {
      body = { action: "cancel", showtimeIds: ids };
    }
    try {
      const response = await fetch("/api/admin/showtimes/bulk", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || "Could not update the selected screening(s).");
      if (action === "cancel") setManageMessage((result.cancelledCount || 0) + " screening(s) cancelled." + (result.skippedCount ? " " + result.skippedCount + " could not be cancelled." : ""));
      else if (action === "move_time") {
        setManageMessage((result.updatedCount || 0) + " screening(s) moved to " + timeLabel(options.newTime) + ".");
        setTimeDraftsByShowtime((current) => { const next = { ...current }; ids.forEach((id) => delete next[String(id)]); return next; });
      } else setManageMessage((result.updatedCount || 0) + " screening(s) updated.");
      await load();
    } catch (cause) {
      setManageError(cause.message);
    } finally {
      setManagementBusy(false);
    }
  }

  function addScreeningDates() {
    if (!activeManagementMovie) return;
    setForm((current) => ({ ...current, movieId: String(activeManagementMovie.id) }));
    document.getElementById("showtime-scheduler")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return <div className="showtime-admin-workspace">
    <section className="admin-panel showtime-create-panel" id="showtime-scheduler">
      <div className="showtime-create-heading"><div><p className="eyebrow">SCHEDULING</p><h2>Create showtimes</h2></div></div>
      <form className="showtime-create-form" onSubmit={submit}>
        <section className="showtime-step">
          <h3>1. Movie</h3>
          <select required value={form.movieId} onChange={(event) => setForm({ movieId: event.target.value })}>
            <option value="">Select movie</option>
            {data.movies.map((movie) => <option key={movie.id} value={movie.id}>{movie.title}</option>)}
          </select>
        </section>

        <section className="showtime-step">
          <h3>2. Dates</h3>
          <div className="showtime-range-controls">
            <label>From<input type="date" min={bangkokDateValue(new Date())} value={rangeStart} onChange={(event) => setRangeStart(event.target.value)} /></label>
            <label>To<input type="date" min={rangeStart || bangkokDateValue(new Date())} value={rangeEnd} onChange={(event) => setRangeEnd(event.target.value)} /></label>
            <button className="button" type="button" onClick={addDateRange}>Add dates</button>
          </div>
          <div className="selected-show-dates" aria-label="Selected show dates">
            {selectedDates.map((date) => <span className="selected-show-date" key={date}>{showDateLabel(date)}<button type="button" aria-label={"Remove " + showDateLabel(date)} onClick={() => removeDate(date)}>×</button></span>)}
            {!selectedDates.length && <span className="no-show-dates">No dates selected.</span>}
          </div>
        </section>

        <section className="showtime-step">
          <div className="showtime-step-heading"><h3>3. Cinemas, screens, times and price</h3><button className="button button-small button-outline" type="button" onClick={selectAllScreens} disabled={!data.cinemas.some((cinema) => cinema.auditoriums.length)}>Select all</button></div>
          <div className="cinema-schedule-list">
            {data.cinemas.map((cinema) => {
              const cinemaId = String(cinema.id);
              const selectedScreens = selectedAuditoriumIdsByCinema[cinemaId] || [];
              const screenIds = cinema.auditoriums.map((screen) => String(screen.auditorium_id));
              const isExpanded = expandedCinemaIds.includes(cinemaId);
              return <article className={"cinema-schedule-item " + (selectedScreens.length ? "selected" : "")} key={cinema.id}>
                <div className="cinema-schedule-header">
                  <TriStateCheckbox className="cinema-schedule-check" ids={screenIds} selectedIds={selectedScreens} onToggle={() => toggleCinema(cinema)} label={<><strong>{cinema.name}</strong><small>{cinema.city}</small></>} />
                  <span className="cinema-screen-count">Screens ({selectedScreens.length}/{screenIds.length})</span>
                  <button className="cinema-expand-button" type="button" aria-expanded={isExpanded} aria-label={(isExpanded ? "Collapse " : "Expand ") + cinema.name} onClick={() => setExpandedCinemaIds((current) => current.includes(cinemaId) ? current.filter((id) => id !== cinemaId) : [...current, cinemaId])}>{isExpanded ? "⌃" : "⌄"}</button>
                </div>
                {isExpanded && <div className="cinema-screen-options">
                  {cinema.auditoriums.map((auditorium) => {
                    const auditoriumId = String(auditorium.auditorium_id);
                    const screenSelected = selectedScreens.includes(auditoriumId);
                    const preset = getScreenPreset(auditorium.screen_type, auditorium.auditorium_name);
                    const prices = pricesByAuditorium[auditoriumId] || defaultSeatPrices(auditorium.screen_type, auditorium.auditorium_name, auditorium.categories);
                    const categories = categoriesForScreen(auditorium.screen_type, auditorium.auditorium_name, auditorium.categories);
                    const suggestedTimes = suggestedTimesByAuditorium[auditoriumId] || [];
                    const customTimes = customTimesByAuditorium[auditoriumId] || [];
                    const selectedTimes = selectedTimesByAuditorium[auditoriumId] || [];
                    return <article className={"cinema-screen-item " + (screenSelected ? "selected" : "")} key={auditoriumId}>
                      <label className="cinema-screen-choice">
                        <input type="checkbox" checked={screenSelected} onChange={() => toggleAuditorium(cinemaId, auditorium)} />
                        <span>{auditorium.auditorium_name}<small className="screen-type-tag">{auditorium.screen_type_name || preset.label}</small></span>
                      </label>
                      {screenSelected && <>
                        <div className="screen-price-editor">
                          <strong>Seat category prices (THB)</strong>
                          <div className="screen-price-grid">
                            {categories.map((category) => <label key={category.name}>{category.name}<input required type="number" min="1" step="1" value={prices[category.name] ?? category.price} onChange={(event) => updateScreenPrice(auditoriumId, category.name, event.target.value)} /></label>)}
                          </div>
                        </div>
                        <div className="screen-time-selection">
                          <strong>Showtimes</strong>
                          <div className="screen-selected-times">
                            {selectedTimes.map((time) => <label className="screen-time-chip" key={time}>
                              <input type="time" aria-label={"Edit " + time + " showtime for " + auditorium.auditorium_name} value={time} onChange={(event) => updateSelectedTime(auditoriumId, time, event.target.value)} />
                              <button type="button" aria-label={"Remove " + timeLabel(time)} onClick={() => removeSelectedTime(auditoriumId, time)}>×</button>
                            </label>)}
                            {!selectedTimes.length && <span className="no-show-dates">No showtimes selected.</span>}
                          </div>
                          {!!suggestedTimes.filter((time) => !selectedTimes.includes(time)).length && <div className="screen-suggested-times" aria-label={"Suggested times for " + auditorium.auditorium_name}>
                            {suggestedTimes.filter((time) => !selectedTimes.includes(time)).map((time) => <button type="button" className="screen-time-suggestion" key={time} disabled={selectedDates.length > 0 && selectedDates.every((date) => isPastTime(date, time))} onClick={() => toggleTime(auditoriumId, time)}>{timeLabel(time)}</button>)}
                          </div>}
                          {!!customTimes.filter((time) => !selectedTimes.includes(time)).length && <div className="screen-suggested-times">
                            {customTimes.filter((time) => !selectedTimes.includes(time)).map((time) => <button type="button" className="screen-time-suggestion" key={time} onClick={() => toggleTime(auditoriumId, time)}>{timeLabel(time)}</button>)}
                          </div>}
                          <div className="custom-time-control">
                            <label>New time<input type="time" value={customTimeDraftsByAuditorium[auditoriumId] || ""} onChange={(event) => setCustomTimeDraftsByAuditorium((current) => ({ ...current, [auditoriumId]: event.target.value }))} /></label>
                            <button className="button button-small button-outline" type="button" disabled={!(customTimeDraftsByAuditorium[auditoriumId] || "")} onClick={() => addCustomTime(auditoriumId)}>+ Time</button>
                          </div>
                          {selectedTimes.length > 0 && <small className="screen-time-runtime">{selectedTimes.length} time(s) · movie runtime {Math.floor(runtime / 60)}h {runtime % 60}m</small>}
                        </div>
                      </>}
                    </article>;
                  })}
                </div>}
              </article>;
            })}
            {!data.cinemas.length && <p className="schedule-field-help">No active cinema screens are available.</p>}
          </div>
        </section>

        <section className="showtime-step showtime-availability-step">
          <h3>4. Availability</h3>
          <select value={availabilityMode} onChange={(event) => setAvailabilityMode(event.target.value)}>
            <option value="bookable">Visible and bookable</option>
            <option value="hidden">Hidden (draft)</option>
          </select>
        </section>

        <div className="showtime-create-footer">
          <div className="showtime-create-summary">
            <span>{selectedCinemaCount} cinema(s)</span><span>{selectedScreenIds.length} screen(s)</span><span>{selectedDates.length} date(s)</span><strong>{generatedShowtimeCount} showtimes</strong>
          </div>
          <button className="button showtime-create-submit" disabled={saving || !generatedShowtimeCount}>{saving ? "Creating…" : "Create showtimes"}</button>
        </div>
      </form>
      {formError && <div className="notice notice-error">{formError}</div>}
      {formMessage && <div className="notice notice-success">{formMessage}</div>}
    </section>

    <section className="admin-panel admin-list-panel showtime-manage-panel">
      <div className="showtime-manager-heading">
        <div><p className="eyebrow">SCHEDULING</p><h2>Manage screenings</h2></div>
        <label className="showtime-movie-filter"><span className="visually-hidden">Movie</span><select value={effectiveMovieFilter} onChange={(event) => setShowtimeMovieFilter(event.target.value)} disabled={!managementMovies.length}>
          <option value="">{managementMovies.length ? "Select movie" : "No scheduled movies"}</option>
          {managementMovies.map((movie) => <option key={movie.id} value={movie.id}>{movie.title}</option>)}
        </select></label>
      </div>

      <div className="showtime-summary-cards" aria-label="Screening summary">
        <div><strong>{overviewSummary.dates}</strong><span>Dates</span></div>
        <div><strong>{overviewSummary.showtimes}</strong><span>Showtimes</span></div>
        <div><strong>{overviewSummary.cinemas}</strong><span>Cinemas</span></div>
        <div><strong>{overviewSummary.reservations}</strong><span>Reservations</span></div>
      </div>

      <div className="screenings-toolbar">
        <label className="screenings-search"><span aria-hidden="true">⌕</span><input type="search" value={showtimeSearch} onChange={(event) => setShowtimeSearch(event.target.value)} placeholder="Search cinema or screen" aria-label="Search cinema or screen" /></label>
        <label className="screenings-status-filter"><span className="visually-hidden">Status</span><select value={showtimeStatusFilter} onChange={(event) => setShowtimeStatusFilter(event.target.value)}><option value="all">All statuses</option><option value="booking_open">Bookable</option><option value="booking_closed">Booking closed</option><option value="hidden">Hidden</option></select></label>
        <button className="button screenings-add-dates" type="button" onClick={addScreeningDates} disabled={!activeManagementMovie}>＋ Add dates</button>
      </div>

      {manageError && <div className="notice notice-error">{manageError}</div>}
      {manageMessage && <div className="notice notice-success">{manageMessage}</div>}
      <div className="screenings-table-wrap">
        <table className="screenings-table">
          <thead><tr><th>Date</th><th>Cinema</th><th>Screen</th><th>Showtimes</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            {screeningRows.map((row) => {
              const ids = row.showtimes.map((show) => Number(show.id));
              const futureIds = row.showtimes.filter(isFutureShow).map((show) => Number(show.id));
              const canManage = futureIds.length > 0;
              return <tr key={row.id}>
                <td data-label="Date">{shortDateLabel(row.date)}</td>
                <td data-label="Cinema">{row.cinema}</td>
                <td data-label="Screen">{row.screen}</td>
                <td data-label="Showtimes"><div className="screening-time-chips">{row.showtimes.map((show) => <span className="screening-time-chip" key={show.id}>{timeLabel(String(show.start_at).slice(11, 16))}</span>)}</div></td>
                <td data-label="Status"><span className={"screening-status status-" + row.status}>{availabilityLabel(row.status)}</span></td>
                <td data-label="Action"><div className="screening-row-actions">
                  {canManage && row.status === "booking_open" && <button className="button button-small button-outline" type="button" disabled={managementBusy} onClick={() => applyShowtimeAction(ids, "booking_closed")}>Close booking</button>}
                  {canManage && row.status === "booking_closed" && <button className="button button-small button-outline" type="button" disabled={managementBusy} onClick={() => applyShowtimeAction(ids, "booking_open")}>Open booking</button>}
                  {canManage && row.status === "hidden" && <button className="button button-small button-outline" type="button" disabled={managementBusy} onClick={() => applyShowtimeAction(ids, "show")}>Show</button>}
                  {canManage && row.status !== "hidden" && <button className="button button-small button-quiet" type="button" disabled={managementBusy} onClick={() => applyShowtimeAction(ids, "hide")}>Hide</button>}
                  <details className="screening-manage-details">
                    <summary>Manage individually</summary>
                    <div className="screening-individual-list">
                      {futureIds.length > 1 && <div className="screening-group-bulk-actions"><strong>{futureIds.length} future showtimes in this group</strong><button className="screening-cancel-action" type="button" disabled={managementBusy} onClick={() => applyShowtimeAction(futureIds, "cancel")}>Cancel group</button></div>}
                      {row.showtimes.map((show) => {
                        const status = showAvailability(show);
                        const future = isFutureShow(show);
                        const showId = String(show.id);
                        const timeDraft = timeDraftsByShowtime[showId] ?? String(show.start_at).slice(11, 16);
                        return <article key={show.id}>
                          <strong>{timeLabel(String(show.start_at).slice(11, 16))} <small>· {Number(show.reservation_count || 0)} reservations</small></strong>
                          {future && status === "booking_open" && <button type="button" disabled={managementBusy} onClick={() => applyShowtimeAction([show.id], "booking_closed")}>Close booking</button>}
                          {future && status === "booking_closed" && <button type="button" disabled={managementBusy} onClick={() => applyShowtimeAction([show.id], "booking_open")}>Open booking</button>}
                          {future && status === "hidden" && <button type="button" disabled={managementBusy} onClick={() => applyShowtimeAction([show.id], "show")}>Show</button>}
                          {future && status !== "hidden" && <button type="button" disabled={managementBusy} onClick={() => applyShowtimeAction([show.id], "hide")}>Hide</button>}
                          {future && <label className="screening-move-time">Move to<input type="time" value={timeDraft} onChange={(event) => setTimeDraftsByShowtime((current) => ({ ...current, [showId]: event.target.value }))} /></label>}
                          {future && <button type="button" disabled={managementBusy || !timeDraft} onClick={() => applyShowtimeAction([show.id], "move_time", { newTime: timeDraft })}>Save time</button>}
                          {future && <button className="screening-cancel-action" type="button" disabled={managementBusy} onClick={() => applyShowtimeAction([show.id], "cancel")}>Cancel</button>}
                          {!future && <small>Started or completed screenings can no longer be changed.</small>}
                        </article>;
                      })}
                    </div>
                  </details>
                </div></td>
              </tr>;
            })}
            {!screeningRows.length && <tr><td className="screenings-empty" colSpan="6">{activeManagementMovie ? "No screenings match these filters." : "Choose a movie to manage its screenings."}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  </div>;
}


