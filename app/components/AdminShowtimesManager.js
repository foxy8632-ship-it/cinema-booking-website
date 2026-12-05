"use client";

import { useEffect, useMemo, useState } from "react";
import { formatDateTime } from "@/lib/format";
import { getScreenPreset } from "@/lib/screen-presets";

const SUGGESTED_TIME_SETS = [
  ["12:00", "15:00", "18:30", "21:30"],
  ["11:30", "14:30", "18:00", "21:00"],
  ["12:30", "15:30", "19:00", "22:00"],
  ["10:30", "13:30", "17:00", "20:00"],
  ["11:00", "14:00", "17:30", "20:30"],
  ["13:00", "16:00", "19:30", "22:30"],
];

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

export default function AdminShowtimesManager() {
  const [data, setData] = useState({ movies: [], cinemas: [], showtimes: [] });
  const [form, setForm] = useState({ movieId: "" });
  const [dateToAdd, setDateToAdd] = useState(getDefaultDate());
  const [selectedDates, setSelectedDates] = useState([getDefaultDate()]);
  const [selectedCinemaIds, setSelectedCinemaIds] = useState([]);
  const [selectedAuditoriumIdsByCinema, setSelectedAuditoriumIdsByCinema] = useState({});
  const [pricesByAuditorium, setPricesByAuditorium] = useState({});
  const [selectedTimesByAuditorium, setSelectedTimesByAuditorium] = useState({});
  const [customTimesByAuditorium, setCustomTimesByAuditorium] = useState({});
  const [customTimeDraftsByAuditorium, setCustomTimeDraftsByAuditorium] = useState({});
  const [removalMovieId, setRemovalMovieId] = useState("");
  const [removalScope, setRemovalScope] = useState("all");
  const [removalCinemaIds, setRemovalCinemaIds] = useState([]);
  const [removing, setRemoving] = useState(false);
  const [bulkError, setBulkError] = useState("");
  const [bulkMessage, setBulkMessage] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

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

  useEffect(() => { load().catch((loadError) => setError(loadError.message)); }, []);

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
    let index = 0;
    const suggestions = {};
    for (const cinema of data.cinemas) {
      for (const auditorium of cinema.auditoriums) {
        suggestions[String(auditorium.auditorium_id)] = SUGGESTED_TIME_SETS[index % SUGGESTED_TIME_SETS.length];
        index++;
      }
    }
    return suggestions;
  }, [data.cinemas]);
  const selectedScreenIds = selectedCinemaIds.flatMap((cinemaId) => selectedAuditoriumIdsByCinema[cinemaId] || []);
  const selectedShowCount = selectedDates.length * selectedScreenIds.reduce((count, auditoriumId) => count + (selectedTimesByAuditorium[auditoriumId]?.length || 0), 0);

  function toggleCinema(cinema) {
    const id = String(cinema.id);
    const selected = selectedCinemaIds.includes(id);
    setSelectedCinemaIds((current) => selected ? current.filter((value) => value !== id) : [...current, id]);
    if (!selected && cinema.auditoriums[0]) {
      setSelectedAuditoriumIdsByCinema((current) => current[id]?.length ? current : ({ ...current, [id]: [String(cinema.auditoriums[0].auditorium_id)] }));
      const firstScreenId = String(cinema.auditoriums[0].auditorium_id);
      setPricesByAuditorium((current) => current[firstScreenId] ? current : ({ ...current, [firstScreenId]: defaultSeatPrices(cinema.auditoriums[0].screen_type, cinema.auditoriums[0].auditorium_name, cinema.auditoriums[0].categories) }));
      setSelectedTimesByAuditorium((current) => current[firstScreenId] ? current : ({ ...current, [firstScreenId]: suggestedTimesByAuditorium[firstScreenId] || SUGGESTED_TIME_SETS[0] }));
    }
  }

  function toggleAuditorium(cinemaId, auditorium) {
    const id = String(auditorium.auditorium_id);
    setSelectedAuditoriumIdsByCinema((current) => {
      const selected = current[cinemaId] || [];
      return { ...current, [cinemaId]: selected.includes(id) ? selected.filter((value) => value !== id) : [...selected, id] };
    });
    setPricesByAuditorium((current) => current[id] ? current : ({ ...current, [id]: defaultSeatPrices(auditorium.screen_type, auditorium.auditorium_name, auditorium.categories) }));
    setSelectedTimesByAuditorium((current) => current[id] ? current : ({ ...current, [id]: suggestedTimesByAuditorium[id] || SUGGESTED_TIME_SETS[0] }));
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

  function addNextSevenDates() {
    if (!dateToAdd) return;
    const base = new Date(`${dateToAdd}T12:00:00`);
    const additions = [];
    for (let offset = 0; offset < 7; offset++) {
      const date = new Date(base);
      date.setDate(base.getDate() + offset);
      additions.push(localDateValue(date));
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
    const suggestions = suggestedTimesByAuditorium[auditoriumId] || SUGGESTED_TIME_SETS[0];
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

  async function submit(event) {
    event.preventDefault(); setError(""); setMessage("");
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
    })));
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
          <select required value={form.movieId} onChange={(event) => setForm({ ...form, movieId: event.target.value })}>
            <option value="">Select movie</option>
            {data.movies.map((movie) => <option key={movie.id} value={movie.id}>{movie.title}</option>)}
          </select>
          {selectedMovie && <small className="showtime-runtime-note">Runtime: {Math.floor(runtime / 60)}h {runtime % 60}m. Screening end times update automatically.</small>}
        </label>
        <fieldset className="show-date-fieldset form-full">
          <legend>Show dates</legend>
          <p className="schedule-field-help">Add as many dates as you need. Each screen's selected times will be scheduled on every selected date.</p>
          <div className="show-date-controls">
            <label>Add a date<input type="date" min={localDateValue(new Date())} value={dateToAdd} onChange={(event) => setDateToAdd(event.target.value)} /></label>
            <button className="button button-small" type="button" disabled={!dateToAdd} onClick={addDate}>Add date</button>
            <button className="button button-small button-outline" type="button" disabled={!dateToAdd} onClick={addNextSevenDates}>Add next 7 days</button>
          </div>
          <div className="selected-show-dates" aria-label="Selected show dates">
            {selectedDates.map((date) => <span className="selected-show-date" key={date}>{showDateLabel(date)}<button type="button" aria-label={`Remove ${showDateLabel(date)}`} onClick={() => removeDate(date)}>×</button></span>)}
            {!selectedDates.length && <span className="no-show-dates">No dates selected yet.</span>}
          </div>
          <p className="schedule-selection-count">{selectedDates.length} date(s) selected</p>
        </fieldset>

        <fieldset className="cinema-schedule-fieldset form-full">
          <legend>Cinemas and screens</legend>
          <p className="schedule-field-help">Select multiple cinemas, screens and suggested times. Set prices and times independently for every screen.</p>
          <div className="cinema-schedule-list">
            {data.cinemas.map((cinema) => {
              const id = String(cinema.id);
              const checked = selectedCinemaIds.includes(id);
              return <article className={`cinema-schedule-item ${checked ? "selected" : ""}`} key={cinema.id}>
                <label className="cinema-schedule-check">
                  <input type="checkbox" checked={checked} onChange={() => toggleCinema(cinema)} />
                  <span><strong>{cinema.name}</strong><small>{cinema.city}</small></span>
                </label>
                {checked && <>
                  <div className="cinema-screen-selector">
                    <strong>Select screen(s)</strong>
                    <div className="cinema-screen-options">
                      {cinema.auditoriums.map((auditorium) => {
                        const auditoriumId = String(auditorium.auditorium_id);
                        const screenSelected = (selectedAuditoriumIdsByCinema[id] || []).includes(auditoriumId);
                        const preset = getScreenPreset(auditorium.screen_type, auditorium.auditorium_name);
                        const prices = pricesByAuditorium[auditoriumId] || defaultSeatPrices(auditorium.screen_type, auditorium.auditorium_name, auditorium.categories);
                        const suggestedTimes = suggestedTimesByAuditorium[auditoriumId] || SUGGESTED_TIME_SETS[0];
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
                              <strong>Suggested times for {auditorium.auditorium_name}</strong>
                              <p className="schedule-field-help">These times apply only to this screen. Change them without affecting other screens.</p>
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

        <button className="button" disabled={saving}>{saving ? "Creating screenings…" : `Create ${selectedShowCount || "selected"} screening(s)`}</button>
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
      <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Movie</th><th>Cinema / screen</th><th>Start</th><th>Status</th><th>Seats</th><th>Actions</th></tr></thead><tbody>{data.showtimes.length ? data.showtimes.map((show) => <tr key={show.id}><td>{show.movie_title}</td><td>{show.cinema_name} · {show.auditorium_name}</td><td>{formatDateTime(show.start_at)}</td><td>{show.status}</td><td>{show.seat_count}</td><td><button className="button button-small button-danger" onClick={() => changeStatus(show, "cancelled")}>Cancel</button></td></tr>) : <tr><td colSpan="6" className="empty-screenings-cell">No scheduled screenings. Removed screenings no longer appear in this list.</td></tr>}</tbody></table></div>
    </section>
  </>;
}


