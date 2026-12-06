"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatDateTime, parseCinemaDateTime } from "@/lib/format";
import { getScreenPreset } from "@/lib/screen-presets";

function localDateValue(date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

function getDefaultDate() {
  const today = bangkokDateValue(new Date());
  const [year, month, day] = today.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

function bangkokDateValue(date) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function timeLabel(value) {
  const [hours, minutes] = value.split(":").map(Number);
  const time = new Date(`2000-01-01T${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:00+07:00`);
  return time.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone: "Asia/Bangkok" });
}

function endTimeLabel(value, runtime) {
  const [hours, minutes] = value.split(":").map(Number);
  const end = new Date(Date.UTC(2000, 0, 1, hours, minutes + runtime) - 7 * 60 * 60 * 1000);
  return end.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone: "Asia/Bangkok" });
}

function isPastTime(date, time) {
  return new Date(`${date}T${time}:00+07:00`).getTime() <= Date.now();
}

function showDateLabel(value) {
  return new Date(`${value}T12:00:00+07:00`).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Bangkok" });
}

function monthsBetweenDates(dates) {
  if (!dates.length) return [];
  const months = [];
  const cursor = new Date(`${dates[0].slice(0, 7)}-01T12:00:00`);
  const lastMonth = dates.at(-1).slice(0, 7);
  while (localDateValue(cursor).slice(0, 7) <= lastMonth) {
    months.push(localDateValue(cursor).slice(0, 7));
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return months;
}

function showAvailability(show) {
  const now = Date.now();
  const timestamp = (value) => parseCinemaDateTime(value)?.getTime() ?? null;
  if (Number(show.public_visibility) === 0 || (timestamp(show.announcement_at) && timestamp(show.announcement_at) > now)) return "hidden";
  if (Number(show.manual_booking_enabled) === 0 || (timestamp(show.booking_closes_at) && timestamp(show.booking_closes_at) <= now)) return "booking_closed";
  if (timestamp(show.booking_opens_at) && timestamp(show.booking_opens_at) > now) return "announced";
  return "booking_open";
}

function availabilityLabel(status) {
  return ({ booking_open: "Booking open", booking_closed: "Booking closed", announced: "Booking not open yet", hidden: "Hidden from customers" })[status] || "No screenings";
}

function dateAvailability(shows) {
  const statuses = new Set(shows.map(showAvailability));
  return statuses.size > 1 ? "mixed" : statuses.values().next().value || "none";
}

function dateAvailabilityLabel(status) {
  return status === "mixed" ? "Mixed availability" : availabilityLabel(status);
}

function scheduleAvailabilityLabel(availability) {
  const now = Date.now();
  const announcedAt = parseCinemaDateTime(availability.announcementAt)?.getTime();
  const bookingOpensAt = parseCinemaDateTime(availability.bookingOpensAt)?.getTime();
  const bookingClosesAt = parseCinemaDateTime(availability.bookingClosesAt)?.getTime();
  if (!availability.publicVisibility || (announcedAt && announcedAt > now)) return "Hidden";
  if (!availability.manualBookingEnabled || (bookingClosesAt && bookingClosesAt <= now)) return "Booking closed";
  if (bookingOpensAt && bookingOpensAt > now) return "Booking not open yet";
  return "Booking open";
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
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [showtimeSearch, setShowtimeSearch] = useState("");
  const [showtimeMovieFilter, setShowtimeMovieFilter] = useState("");
  const [showtimeFromDate, setShowtimeFromDate] = useState("");
  const [showtimeToDate, setShowtimeToDate] = useState("");
  const [showtimeExactDate, setShowtimeExactDate] = useState("");
  const [showtimeStatusFilter, setShowtimeStatusFilter] = useState("all");
  const [selectedShowtimeIds, setSelectedShowtimeIds] = useState([]);
  const [expandedShowtimeDates, setExpandedShowtimeDates] = useState([]);
  const [expandedShowtimeCinemas, setExpandedShowtimeCinemas] = useState([]);
  const [expandedShowtimeScreens, setExpandedShowtimeScreens] = useState([]);
  const [managementMonth, setManagementMonth] = useState(getDefaultDate().slice(0, 7));
  const [bulkNewTime, setBulkNewTime] = useState("");
  const [bulkAnnouncementAt, setBulkAnnouncementAt] = useState("");
  const [bulkBookingOpensAt, setBulkBookingOpensAt] = useState("");
  const [bulkBookingClosesAt, setBulkBookingClosesAt] = useState("");
  const [bulkPublicVisibility, setBulkPublicVisibility] = useState(true);
  const [bulkManualBooking, setBulkManualBooking] = useState(true);
  const [bulkUpdateToggles, setBulkUpdateToggles] = useState(false);
  const [bulkWindowFields, setBulkWindowFields] = useState([]);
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
  const selectedShowCount = selectedDates.length * selectedScreenIds.reduce((count, auditoriumId) => count + (selectedTimesByAuditorium[auditoriumId]?.length || 0), 0);
  const currentSchedulePreview = selectedCinemaIds.flatMap((cinemaId) => {
    const cinema = data.cinemas.find((item) => String(item.id) === String(cinemaId));
    return (selectedAuditoriumIdsByCinema[cinemaId] || []).flatMap((auditoriumId) => {
      const screen = cinema?.auditoriums.find((item) => String(item.auditorium_id) === String(auditoriumId));
      return selectedDates.flatMap((date) => (selectedTimesByAuditorium[auditoriumId] || []).map((time) => ({ date, time, cinema: cinema?.name || `Cinema ${cinemaId}`, screen: screen?.auditorium_name || `Screen ${auditoriumId}`, availability: { ...availability } })));
    });
  });
  const queuedSchedulePreview = scheduleGroups.flatMap((group) => group.schedules.flatMap((schedule) => {
    const cinema = data.cinemas.find((item) => String(item.id) === String(schedule.cinemaId));
    const screen = cinema?.auditoriums.find((item) => String(item.auditorium_id) === String(schedule.auditoriumId));
    return schedule.startAts.map((startAt) => ({ date: startAt.slice(0, 10), time: startAt.slice(11, 16), cinema: cinema?.name || `Cinema ${schedule.cinemaId}`, screen: screen?.auditorium_name || `Screen ${schedule.auditoriumId}`, availability: group.availability }));
  }));
  const completeSchedulePreview = [...queuedSchedulePreview, ...currentSchedulePreview];
  const hasUnsubmittedSchedule = scheduleGroups.length > 0 || selectedScreenIds.length > 0;
  const effectiveMovieFilter = showtimeMovieFilter || String(managementMovies[0]?.id || "");
  const activeManagementMovie = managementMovies.find((movie) => String(movie.id) === effectiveMovieFilter);
  const activeMovieShowtimes = useMemo(() => data.showtimes.filter((show) => String(show.movie_id) === effectiveMovieFilter), [data.showtimes, effectiveMovieFilter]);
  const overviewDates = useMemo(() => [...new Set(activeMovieShowtimes.map((show) => String(show.start_at || "").slice(0, 10)).filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)))].sort(), [activeMovieShowtimes]);
  const overviewSummary = useMemo(() => {
    const dateShows = new Map();
    for (const show of activeMovieShowtimes) {
      const key = String(show.start_at || "").slice(0, 10);
      if (!dateShows.has(key)) dateShows.set(key, []);
      dateShows.get(key).push(show);
    }
    const dateCollections = [...dateShows.values()];
    const statuses = dateCollections.map(dateAvailability);
    const bookableDateCount = dateCollections.filter((shows) => shows.some((show) => showAvailability(show) === "booking_open")).length;
    return {
      dates: statuses.length,
      openDates: bookableDateCount,
      closedDates: statuses.length - bookableDateCount,
      hiddenDates: dateCollections.filter((shows) => shows.some((show) => showAvailability(show) === "hidden")).length,
      cinemas: new Set(activeMovieShowtimes.map((show) => String(show.cinema_id))).size,
      showtimes: activeMovieShowtimes.length,
      reservations: activeMovieShowtimes.reduce((total, show) => total + Number(show.reservation_count || 0), 0),
      firstDate: overviewDates[0] || "",
      lastDate: overviewDates.at(-1) || "",
    };
  }, [activeMovieShowtimes, overviewDates]);
  const filteredShowtimes = useMemo(() => {
    const query = showtimeSearch.trim().toLocaleLowerCase();
    return data.showtimes.filter((show) => {
      const date = String(show.start_at || "").slice(0, 10);
      return String(show.movie_id) === effectiveMovieFilter
        && (!showtimeFromDate || date >= showtimeFromDate)
        && (!showtimeToDate || date <= showtimeToDate)
        && (!showtimeExactDate || date === showtimeExactDate)
        && (showtimeStatusFilter === "all" || showAvailability(show) === showtimeStatusFilter)
        && (!query || [show.movie_title, show.cinema_name, show.auditorium_name, show.start_at].some((value) => String(value || "").toLocaleLowerCase().includes(query)));
    });
  }, [data.showtimes, showtimeSearch, effectiveMovieFilter, showtimeFromDate, showtimeToDate, showtimeExactDate, showtimeStatusFilter]);
  const showtimeHierarchy = useMemo(() => {
    const dates = new Map();
    for (const show of filteredShowtimes) {
      const dateKey = String(show.start_at || "").slice(0, 10);
      if (!dates.has(dateKey)) dates.set(dateKey, { id: dateKey, date: dateKey, showtimes: [], cinemas: new Map() });
      const date = dates.get(dateKey);
      const cinemaKey = String(show.cinema_id);
      if (!date.cinemas.has(cinemaKey)) date.cinemas.set(cinemaKey, { id: `${dateKey}-${cinemaKey}`, name: show.cinema_name, screens: new Map() });
      const cinema = date.cinemas.get(cinemaKey);
      const screenKey = String(show.auditorium_id);
      if (!cinema.screens.has(screenKey)) cinema.screens.set(screenKey, { id: `${dateKey}-${screenKey}`, name: show.auditorium_name, showtimes: [] });
      cinema.screens.get(screenKey).showtimes.push(show);
      date.showtimes.push(show);
    }
    return [...dates.values()].sort((a, b) => a.date.localeCompare(b.date)).map((date) => ({
      ...date,
      status: dateAvailability(date.showtimes),
      cinemas: [...date.cinemas.values()].map((cinema) => ({
        ...cinema,
        screens: [...cinema.screens.values()].map((screen) => ({ ...screen, showtimes: screen.showtimes.sort((a, b) => String(a.start_at).localeCompare(String(b.start_at))) })).sort((a, b) => a.name.localeCompare(b.name)),
      })).sort((a, b) => a.name.localeCompare(b.name)),
    }));
  }, [filteredShowtimes]);
  const filteredShowtimeIds = filteredShowtimes.map((show) => String(show.id));
  const selectedShows = data.showtimes.filter((show) => selectedShowtimeIds.includes(String(show.id)));
  const selectedSummary = {
    dates: new Set(selectedShows.map((show) => String(show.start_at || "").slice(0, 10))).size,
    cinemas: new Set(selectedShows.map((show) => String(show.cinema_id))).size,
    screens: new Set(selectedShows.map((show) => String(show.auditorium_id))).size,
    reservations: selectedShows.reduce((total, show) => total + Number(show.reservation_count || 0), 0),
  };
  const calendarMonths = useMemo(() => monthsBetweenDates(overviewDates), [overviewDates]);
  const displayedManagementMonth = calendarMonths.includes(managementMonth) ? managementMonth : calendarMonths[0] || managementMonth;
  const calendarMonthDateCount = displayedManagementMonth ? new Date(Date.UTC(Number(displayedManagementMonth.slice(0, 4)), Number(displayedManagementMonth.slice(5, 7)), 0)).getUTCDate() : 0;
  const calendarMonthFirstDay = displayedManagementMonth ? new Date(`${displayedManagementMonth}-01T12:00:00+07:00`).getUTCDay() : 0;
  const managementCalendarDays = displayedManagementMonth ? [
    ...Array.from({ length: calendarMonthFirstDay }, (_, index) => ({ id: `empty-${index}`, empty: true })),
    ...Array.from({ length: calendarMonthDateCount }, (_, index) => {
      const date = `${displayedManagementMonth}-${String(index + 1).padStart(2, "0")}`;
      const shows = activeMovieShowtimes.filter((show) => String(show.start_at || "").slice(0, 10) === date);
      return { id: date, date, shows, status: dateAvailability(shows) };
    }),
  ] : [];
  const currentAvailabilityLabel = scheduleAvailabilityLabel(availability);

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
    const setter = level === "date" ? setExpandedShowtimeDates : level === "cinema" ? setExpandedShowtimeCinemas : setExpandedShowtimeScreens;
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
    while (cursor <= last) { const value = localDateValue(cursor); if (value >= bangkokDateValue(new Date()) && !excludedRangeDates.includes(value)) additions.push(value); cursor.setDate(cursor.getDate() + 1); }
    setSelectedDates((current) => [...new Set([...current, ...additions])].sort());
    setError("");
  }

  function addCalendarMonth() {
    if (!/^\d{4}-\d{2}$/.test(monthToAdd)) { setError("Choose a month first."); return; }
    const [year, month] = monthToAdd.split("-").map(Number);
    const days = new Date(year, month, 0).getDate();
    const additions = Array.from({ length: days }, (_, index) => localDateValue(new Date(year, month - 1, index + 1, 12))).filter((value) => value >= bangkokDateValue(new Date()) && !excludedRangeDates.includes(value));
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
    if (status === "cancelled" && !window.confirm(`Cancel ${show.movie_title} at ${show.cinema_name} / ${show.auditorium_name} on ${formatDateTime(show.start_at)}? ${Number(show.reservation_count || 0)} existing reservation(s) will enter the cancellation/refund workflow. A screening with checked-in tickets cannot be cancelled.`)) return;
    setError(""); setMessage("");
    const response = await fetch(`/api/admin/showtimes/${show.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) { setError(result.message || "Could not update showtime."); return; }
    setMessage(`Showtime ${status}.`);
    await load();
  }

  async function applyBulkShowtimeAction(action, options = {}) {
    setBulkManageError(""); setBulkManageMessage("");
    if (!selectedShowtimeIds.length) { setBulkManageError("Select one or more showtimes first."); return; }
    if (action === "cancel") {
      const examples = selectedShows.slice(0, 5).map((show) => `${show.movie_title} · ${show.cinema_name} / ${show.auditorium_name} · ${formatDateTime(show.start_at)} · ${Number(show.reservation_count || 0)} reservation(s)`).join("\n");
      const more = selectedShows.length > 5 ? `\n…and ${selectedShows.length - 5} more.` : "";
      if (!window.confirm(`Cancel ${selectedShowtimeIds.length} selected future screening(s) across ${selectedSummary.dates} date(s), ${selectedSummary.cinemas} cinema(s), and ${selectedSummary.screens} screen(s)?\n\n${selectedSummary.reservations} existing reservation(s) will enter the cancellation/refund workflow. Screenings with checked-in tickets will be kept.\n\n${examples}${more}`)) return;
    }
    if (action === "edit_time" && !options.newTime) { setBulkManageError("Choose a new showtime first."); return; }
    const status = options.status || "booking_open";
    const windowFields = options.windowFields || bulkWindowFields;
    const updateToggles = options.updateToggles ?? bulkUpdateToggles;
    if (action === "availability" && status === "keep" && !windowFields.length && !updateToggles) { setBulkManageError("Select at least one booking window or availability toggle to update."); return; }
    const settings = {
      status,
      publicVisibility: status === "hidden" ? false : status === "keep" ? bulkPublicVisibility : true,
      manualBookingEnabled: status === "booking_closed" ? false : status === "keep" ? bulkManualBooking : true,
      announcementAt: status === "booking_open" ? null : bulkAnnouncementAt || null,
      bookingOpensAt: status === "booking_open" || status === "booking_closed" ? null : bulkBookingOpensAt || null,
      bookingClosesAt: status === "booking_open" ? null : bulkBookingClosesAt || null,
      windowFields,
      updateToggles,
    };
    setBulkApplying(true);
    try {
      const response = await fetch("/api/admin/showtimes/bulk", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, showtimeIds: selectedShowtimeIds.map(Number), availability: settings, visible: options.visible, newTime: options.newTime }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || "Could not update the selected showtimes.");
      const updateMessage = action === "cancel"
        ? `${result.cancelledCount} showtime(s) cancelled through the reservation workflow.${result.skippedCount ? ` ${result.skippedCount} were kept because they had checked-in tickets or had already started.` : ""}`
        : action === "edit_time"
          ? `${result.updatedCount} showtime(s) moved to ${timeLabel(options.newTime)}.`
          : action === "visibility"
            ? `${result.updatedCount} showtime(s) ${options.visible ? "shown to" : "hidden from"} customers.`
            : `${result.updatedCount} showtime(s) updated.${result.skippedCount ? ` ${result.skippedCount} past or inactive showtime(s) were skipped.` : ""}`;
      setBulkManageMessage(updateMessage);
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
    <section className="admin-panel" id="showtime-scheduler">
      <h2>Schedule screenings</h2>
      <p className="admin-note">Choose one movie and multiple cinemas. Each screen has its own seat prices and suggested showtimes across every selected date.</p>
      <form className="admin-form showtime-admin-form" onSubmit={submit}>
        <label className="showtime-movie-select"><span className="schedule-step-label">1. Select movie</span>
          <select required disabled={scheduleGroups.length > 0} value={form.movieId} onChange={(event) => setForm({ ...form, movieId: event.target.value })}>
            <option value="">Select movie</option>
            {data.movies.map((movie) => <option key={movie.id} value={movie.id}>{movie.title}</option>)}
          </select>
          {scheduleGroups.length > 0 && <small className="showtime-runtime-note">Queued groups share this movie. Clear the queue to choose a different movie.</small>}
          {selectedMovie && <small className="showtime-runtime-note">Runtime: {Math.floor(runtime / 60)}h {runtime % 60}m. Screening end times update automatically.</small>}
        </label>
        <fieldset className="show-date-fieldset form-full">
          <legend>2. Select screening dates</legend>
          <p className="schedule-field-help">Add as many dates as you need. Each screen&apos;s selected times will be scheduled on every selected date.</p>
          <div className="show-date-controls">
            <label>Add a date<input type="date" min={bangkokDateValue(new Date())} value={dateToAdd} onChange={(event) => setDateToAdd(event.target.value)} /></label>
            <button className="button button-small" type="button" disabled={!dateToAdd} onClick={addDate}>Add date</button>
            <button className="button button-small button-outline" type="button" disabled={!dateToAdd} onClick={addNextSevenDates}>Add next 7 days</button>
            <label>Month<input type="month" value={monthToAdd} onChange={(event) => setMonthToAdd(event.target.value)} /></label><button className="button button-small button-outline" type="button" onClick={addCalendarMonth}>Add month</button>
          </div>
          <div className="show-date-range-controls"><label>Range start<input type="date" min={bangkokDateValue(new Date())} value={rangeStart} onChange={(event) => setRangeStart(event.target.value)} /></label><label>Range end<input type="date" min={rangeStart || bangkokDateValue(new Date())} value={rangeEnd} onChange={(event) => setRangeEnd(event.target.value)} /></label><button className="button button-small" type="button" onClick={addDateRange}>Add date range</button><label>Exclude date<input type="date" min={bangkokDateValue(new Date())} value={excludeDateDraft} onChange={(event) => setExcludeDateDraft(event.target.value)} /></label><button className="button button-small button-outline" type="button" onClick={addExcludedDate} disabled={!excludeDateDraft}>Exclude date</button></div>
          {excludedRangeDates.length > 0 && <div className="excluded-show-dates"><strong>Excluded from added ranges/months:</strong>{excludedRangeDates.map((date) => <span key={date}>{showDateLabel(date)}<button type="button" onClick={() => setExcludedRangeDates((current) => current.filter((value) => value !== date))} aria-label={`Remove ${showDateLabel(date)} from exclusions`}>×</button></span>)}</div>}
          <div className="selected-show-dates" aria-label="Selected show dates">
            {selectedDates.map((date) => <span className="selected-show-date" key={date}>{showDateLabel(date)}<button type="button" aria-label={`Remove ${showDateLabel(date)}`} onClick={() => removeDate(date)}>×</button></span>)}
            {!selectedDates.length && <span className="no-show-dates">No dates selected yet.</span>}
          </div>
          <div className="show-date-footer"><p className="schedule-selection-count">{selectedDates.length} date(s) selected</p><button className="button button-small button-quiet" type="button" disabled={!selectedDates.length} onClick={() => setSelectedDates([])}>Deselect all dates</button></div>
        </fieldset>

        {scheduleGroups.length > 0 && <section className="schedule-group-queue form-full"><div><strong>Queued schedule groups ({scheduleGroups.length})</strong><p className="schedule-field-help">Each group can use its own dates, cinemas, screens, showtimes, and booking settings. Nothing is saved until you create the queued groups.</p></div><div className="schedule-group-list">{scheduleGroups.map((group, index) => <article key={group.id}><strong>Group {index + 1}</strong><span>{group.dates.length} date(s): {group.dates.map(showDateLabel).join(", ")}</span><span>{group.cinemaCount} cinema(s) · {group.schedules.length} screen(s) · {group.slotCount} slots · {group.availability.publicVisibility ? group.availability.manualBookingEnabled ? "Visible / booking enabled" : "Visible / booking closed" : "Hidden"}</span><div className="schedule-group-preview">{group.schedules.map((schedule) => { const cinema = data.cinemas.find((item) => String(item.id) === String(schedule.cinemaId)); const screen = cinema?.auditoriums.find((item) => String(item.auditorium_id) === String(schedule.auditoriumId)); return <span key={`${schedule.cinemaId}-${schedule.auditoriumId}`}>{cinema?.name || `Cinema ${schedule.cinemaId}`} · {screen?.auditorium_name || `Screen ${schedule.auditoriumId}`} · {schedule.startAts.map((startAt) => `${startAt.slice(0, 10)} ${timeLabel(startAt.slice(11, 16))}`).join(", ")}</span>; })}</div><button className="button button-small button-danger" type="button" onClick={() => setScheduleGroups((current) => current.filter((item) => item.id !== group.id))}>Remove group</button></article>)}</div><button className="button button-small button-quiet" type="button" onClick={() => { if (window.confirm("Clear all unsaved schedule groups?")) setScheduleGroups([]); }}>Clear queue</button></section>}

        <fieldset className="cinema-schedule-fieldset form-full">
          <legend>3. Select cinemas, screens and showtime hours</legend>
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

        <fieldset className="showtime-availability-fieldset form-full">
          <legend>4. Configure visibility and booking availability</legend>
          <p className="schedule-field-help">These settings apply to this schedule group. Visibility and booking availability stay independent. Leave the optional times empty to manage availability manually.</p>
          <div className="showtime-availability-controls">
            <label>Customer visibility<select value={availability.publicVisibility ? "public" : "hidden"} onChange={(event) => setAvailability((current) => ({ ...current, publicVisibility: event.target.value === "public" }))}><option value="public">Visible to customers</option><option value="hidden">Hidden from customers</option></select></label>
            <label>Manual booking<select value={availability.manualBookingEnabled ? "enabled" : "disabled"} onChange={(event) => setAvailability((current) => ({ ...current, manualBookingEnabled: event.target.value === "enabled" }))}><option value="enabled">Enabled</option><option value="disabled">Disabled</option></select></label>
          </div>
          <details className="schedule-advanced-settings">
            <summary>Advanced Settings · announcement and automatic booking times</summary>
            <p className="schedule-field-help">Optional Asia/Bangkok date and time values. A booking window can open or close automatically while the screening remains on the schedule.</p>
            <div className="showtime-availability-controls"><label>Announcement date/time<input type="datetime-local" value={availability.announcementAt} onChange={(event) => setAvailability((current) => ({ ...current, announcementAt: event.target.value }))} /></label><label>Booking opens<input type="datetime-local" value={availability.bookingOpensAt} onChange={(event) => setAvailability((current) => ({ ...current, bookingOpensAt: event.target.value }))} /></label><label>Booking closes<input type="datetime-local" value={availability.bookingClosesAt} onChange={(event) => setAvailability((current) => ({ ...current, bookingClosesAt: event.target.value }))} /></label></div>
          </details>
          <p className="schedule-selection-count">Current preview status: <strong>{currentAvailabilityLabel}</strong></p>
        </fieldset>

        {completeSchedulePreview.length > 0 && <section className="schedule-creation-preview form-full"><div><strong>Review schedule before creation</strong><p className="schedule-field-help">{form.movieId ? selectedMovie?.title : "Select a movie"} · {completeSchedulePreview.length} slot(s) across {new Set(completeSchedulePreview.map((item) => item.date)).size} date(s), {new Set(completeSchedulePreview.map((item) => item.cinema)).size} cinema(s), and {new Set(completeSchedulePreview.map((item) => item.screen)).size} screen(s).</p></div><details><summary>Show all dates, cinemas, screens and hours</summary><div className="schedule-creation-preview-list">{completeSchedulePreview.map((item, index) => <span key={`${item.date}-${item.cinema}-${item.screen}-${item.time}-${index}`}>{showDateLabel(item.date)} · {item.cinema} / {item.screen} · {timeLabel(item.time)} · {item.availability.publicVisibility ? "Visible" : "Hidden"} / {item.availability.manualBookingEnabled ? "Booking enabled" : "Booking closed"}</span>)}</div></details></section>}

        <div className="showtime-submit-actions"><button className="button button-outline" type="button" disabled={saving} onClick={queueCurrentScheduleGroup}>Add current configuration as a schedule group</button><button className="button" disabled={saving}>{saving ? "Creating screenings…" : scheduleGroups.length ? `Create ${scheduleGroups.length} queued group(s)` : `Create ${selectedShowCount || "selected"} screening(s)`}</button></div>
      </form>
      {error && <div className="notice notice-error">{error}</div>}
      {message && <div className="notice notice-success">{message}</div>}
      <p className="admin-note">Each screen type creates its own default seat layout and price categories. You can adjust the THB prices for each selected screen before creating screenings.</p>
    </section>
    <section className="admin-panel admin-list-panel">
      <div className="showtime-manager-heading"><div><p className="eyebrow">MOVIE-FIRST MANAGEMENT</p><h2>Manage screenings</h2><p className="admin-note">Pick a movie to review every screening date, booking status, cinema and showtime in one place.</p></div><label className="showtime-movie-filter">Movie<select value={effectiveMovieFilter} onChange={(event) => { setShowtimeMovieFilter(event.target.value); setShowtimeExactDate(""); }} disabled={!managementMovies.length}><option value="">{managementMovies.length ? "Select movie" : "No scheduled movies"}</option>{managementMovies.map((movie) => <option key={movie.id} value={movie.id}>{movie.title}</option>)}</select></label></div>
      {activeManagementMovie && <>
        <section className="showtime-movie-overview" aria-label={`${activeManagementMovie.title} screening overview`}>
          <div className="showtime-overview-title"><strong>{activeManagementMovie.title}</strong><span>{overviewSummary.firstDate ? `${showDateLabel(overviewSummary.firstDate)} – ${showDateLabel(overviewSummary.lastDate)}` : "No screening dates"}</span></div>
          <div className="showtime-overview-stats"><span><strong>{overviewSummary.dates}</strong> screening dates</span><span><strong>{overviewSummary.openDates}</strong> bookable dates</span><span><strong>{overviewSummary.closedDates}</strong> non-bookable dates</span><span><strong>{overviewSummary.hiddenDates}</strong> dates with hidden screenings</span><span><strong>{overviewSummary.cinemas}</strong> cinemas</span><span><strong>{overviewSummary.showtimes}</strong> showtimes</span><span><strong>{overviewSummary.reservations}</strong> reservations</span></div>
        </section>
        {overviewDates.length > 0 && <section className="showtime-admin-calendar" aria-label="Screening dates and availability">
          <div className="showtime-admin-calendar-heading"><strong>{new Date(`${displayedManagementMonth}-01T12:00:00+07:00`).toLocaleDateString([], { month: "long", year: "numeric", timeZone: "Asia/Bangkok" })}</strong><div><button className="button button-small button-quiet" type="button" aria-label="Previous screening month" disabled={calendarMonths.indexOf(displayedManagementMonth) <= 0} onClick={() => setManagementMonth(calendarMonths[calendarMonths.indexOf(displayedManagementMonth) - 1])}>←</button><button className="button button-small button-quiet" type="button" aria-label="Next screening month" disabled={calendarMonths.indexOf(displayedManagementMonth) === -1 || calendarMonths.indexOf(displayedManagementMonth) >= calendarMonths.length - 1} onClick={() => setManagementMonth(calendarMonths[calendarMonths.indexOf(displayedManagementMonth) + 1])}>→</button></div></div>
          <button className={`showtime-admin-date all-dates${!showtimeExactDate ? " active" : ""}`} type="button" onClick={() => setShowtimeExactDate("")}>All dates</button>
          <div className="showtime-admin-weekdays" aria-hidden="true">{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => <span key={day}>{day}</span>)}</div>
          <div className="showtime-admin-date-grid">{managementCalendarDays.map((day) => {
            if (day.empty) return <span className="showtime-admin-calendar-blank" key={day.id} />;
            return <button key={day.date} type="button" className={`showtime-admin-date status-${day.status}${showtimeExactDate === day.date ? " active" : ""}`} aria-pressed={showtimeExactDate === day.date} onClick={() => setShowtimeExactDate(showtimeExactDate === day.date ? "" : day.date)}><strong>{Number(day.date.slice(-2))}</strong><span className={`availability-tag status-${day.status}`}>{dateAvailabilityLabel(day.status)}</span><small>{day.shows.length ? `${day.shows.length} screening(s)` : "Add screening"}</small></button>;
          })}</div>
          <p className="schedule-field-help">Dates are based on scheduled screenings for this movie. Mixed dates retain their open showtimes.</p>
        </section>}
      </>}
      <div className="showtime-bulk-manager">
        <div className="showtime-bulk-filters"><label>Search cinemas, screens or showtimes<input type="search" value={showtimeSearch} onChange={(event) => setShowtimeSearch(event.target.value)} placeholder="Search schedule" /></label><label>From date<input type="date" value={showtimeFromDate} onChange={(event) => setShowtimeFromDate(event.target.value)} /></label><label>To date<input type="date" value={showtimeToDate} onChange={(event) => setShowtimeToDate(event.target.value)} /></label><label>Availability<select value={showtimeStatusFilter} onChange={(event) => setShowtimeStatusFilter(event.target.value)}><option value="all">All statuses</option><option value="booking_open">Booking open</option><option value="booking_closed">Booking closed</option><option value="announced">Booking not open yet</option><option value="hidden">Hidden from customers</option></select></label></div>
        <div className="showtime-bulk-toolbar"><strong>{filteredShowtimes.length} matching · {selectedShowtimeIds.length} selected</strong><button className="button button-small button-quiet" type="button" onClick={() => applyShowtimeSelection(filteredShowtimeIds, true)} disabled={!filteredShowtimes.length}>Select all matching</button><button className="button button-small button-quiet" type="button" onClick={() => applyShowtimeSelection(filteredShowtimeIds, false)} disabled={!filteredShowtimeIds.some((id) => selectedShowtimeIds.includes(id))}>Deselect matching</button><button className="button button-small button-quiet" type="button" onClick={() => setSelectedShowtimeIds([])} disabled={!selectedShowtimeIds.length}>Clear selection</button><button className="button button-small button-outline" type="button" onClick={() => { setExpandedShowtimeDates(showtimeHierarchy.map((date) => date.id)); setExpandedShowtimeCinemas(showtimeHierarchy.flatMap((date) => date.cinemas.map((cinema) => cinema.id))); setExpandedShowtimeScreens(showtimeHierarchy.flatMap((date) => date.cinemas.flatMap((cinema) => cinema.screens.map((screen) => screen.id)))); }}>Expand all</button><button className="button button-small button-outline" type="button" onClick={() => { setExpandedShowtimeDates([]); setExpandedShowtimeCinemas([]); setExpandedShowtimeScreens([]); }}>Collapse all</button><button className="button button-small button-outline" type="button" disabled={!activeManagementMovie || !data.movies.some((movie) => String(movie.id) === String(activeManagementMovie.id))} onClick={() => { setForm((current) => ({ ...current, movieId: String(activeManagementMovie.id) })); if (showtimeExactDate) { setDateToAdd(showtimeExactDate); setRangeStart(showtimeExactDate); setRangeEnd(showtimeExactDate); setSelectedDates((current) => [...new Set([...current, showtimeExactDate])].sort()); } document.getElementById("showtime-scheduler")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>Add screening dates</button></div>
        {selectedShowtimeIds.length > 0 && <section className="showtime-bulk-actions"><div className="showtime-bulk-preview"><strong>Preview: {selectedShowtimeIds.length} showtime(s) · {selectedSummary.dates} date(s) · {selectedSummary.cinemas} cinema(s) · {selectedSummary.screens} screen(s) · {selectedSummary.reservations} reservation(s)</strong><div>{selectedShows.slice(0, 20).map((show) => <span key={show.id}>{show.movie_title} · {show.cinema_name} / {show.auditorium_name} · {formatDateTime(show.start_at)} · {Number(show.reservation_count || 0)} reservation(s)</span>)}{selectedShowtimeIds.length > 20 && <small>and {selectedShowtimeIds.length - 20} more</small>}</div></div>
          <div className="showtime-quick-actions"><strong>Bulk actions</strong><button className="button button-small" type="button" disabled={bulkApplying} onClick={() => applyBulkShowtimeAction("availability", { status: "booking_open" })}>Open booking</button><button className="button button-small button-outline" type="button" disabled={bulkApplying} onClick={() => applyBulkShowtimeAction("availability", { status: "booking_closed" })}>Close booking</button><button className="button button-small button-outline" type="button" disabled={bulkApplying} onClick={() => applyBulkShowtimeAction("visibility", { visible: true })}>Show to customers</button><button className="button button-small button-outline" type="button" disabled={bulkApplying} onClick={() => applyBulkShowtimeAction("visibility", { visible: false })}>Hide from customers</button><button className="button button-small button-danger" type="button" disabled={bulkApplying} onClick={() => applyBulkShowtimeAction("cancel")}>Cancel selected screenings</button></div>
          <details className="showtime-bulk-advanced"><summary>Automatic booking windows and showtime hours</summary><div className="showtime-bulk-action-controls"><div className="showtime-window-edit"><label><input type="checkbox" checked={bulkWindowFields.includes("announcementAt")} onChange={(event) => setBulkWindowFields((current) => event.target.checked ? [...new Set([...current, "announcementAt"])] : current.filter((field) => field !== "announcementAt"))} />Update announcement time</label><input type="datetime-local" value={bulkAnnouncementAt} onChange={(event) => { setBulkAnnouncementAt(event.target.value); setBulkWindowFields((current) => current.includes("announcementAt") ? current : [...current, "announcementAt"]); }} /></div><div className="showtime-window-edit"><label><input type="checkbox" checked={bulkWindowFields.includes("bookingOpensAt")} onChange={(event) => setBulkWindowFields((current) => event.target.checked ? [...new Set([...current, "bookingOpensAt"])] : current.filter((field) => field !== "bookingOpensAt"))} />Update booking opening time</label><input type="datetime-local" value={bulkBookingOpensAt} onChange={(event) => { setBulkBookingOpensAt(event.target.value); setBulkWindowFields((current) => current.includes("bookingOpensAt") ? current : [...current, "bookingOpensAt"]); }} /></div><div className="showtime-window-edit"><label><input type="checkbox" checked={bulkWindowFields.includes("bookingClosesAt")} onChange={(event) => setBulkWindowFields((current) => event.target.checked ? [...new Set([...current, "bookingClosesAt"])] : current.filter((field) => field !== "bookingClosesAt"))} />Update booking closing time</label><input type="datetime-local" value={bulkBookingClosesAt} onChange={(event) => { setBulkBookingClosesAt(event.target.value); setBulkWindowFields((current) => current.includes("bookingClosesAt") ? current : [...current, "bookingClosesAt"]); }} /></div><label>Move selected showtimes to<input type="time" value={bulkNewTime} onChange={(event) => setBulkNewTime(event.target.value)} /></label><button className="button button-small" type="button" disabled={bulkApplying || (!bulkWindowFields.length && !bulkUpdateToggles)} onClick={() => applyBulkShowtimeAction("availability", { status: "keep", windowFields: bulkWindowFields, updateToggles: bulkUpdateToggles })}>Save booking schedule</button><button className="button button-small button-outline" type="button" disabled={bulkApplying || !bulkNewTime} onClick={() => applyBulkShowtimeAction("edit_time", { newTime: bulkNewTime })}>Update showtime hours</button><div className="showtime-bulk-toggles"><label><input type="checkbox" checked={bulkUpdateToggles} onChange={(event) => setBulkUpdateToggles(event.target.checked)} />Also set visibility and manual booking</label><label><input type="checkbox" checked={bulkPublicVisibility} onChange={(event) => setBulkPublicVisibility(event.target.checked)} />Visible to customers</label><label><input type="checkbox" checked={bulkManualBooking} onChange={(event) => setBulkManualBooking(event.target.checked)} />Manual booking enabled</label></div></div></details>
        </section>}
        {bulkManageError && <div className="notice notice-error">{bulkManageError}</div>}{bulkManageMessage && <div className="notice notice-success">{bulkManageMessage}</div>}
        <div className="showtime-hierarchy">{showtimeHierarchy.length ? showtimeHierarchy.map((date) => {
          const dateIds = date.showtimes.map((show) => show.id);
          const dateExpanded = expandedShowtimeDates.includes(date.id);
          const dateObject = new Date(`${date.date}T12:00:00`);
          return <section className="showtime-hierarchy-date" key={date.id}><div className="showtime-hierarchy-heading"><TriStateCheckbox ids={dateIds} selectedIds={selectedShowtimeIds} onToggle={applyShowtimeSelection} label={<><strong>{dateObject.toLocaleDateString([], { weekday: "long", month: "short", day: "numeric", year: "numeric" })}</strong><span className={`availability-tag status-${date.status}`}>{dateAvailabilityLabel(date.status)}</span><small>{dateIds.length} showtime(s) · {date.showtimes.reduce((total, show) => total + Number(show.reservation_count || 0), 0)} reservation(s)</small></>} /><button className="button button-small button-quiet" type="button" aria-expanded={dateExpanded} onClick={() => toggleShowtimeExpand(date.id, "date")}>{dateExpanded ? "Collapse" : "Expand"}</button></div>{dateExpanded && date.cinemas.map((cinema) => {
            const cinemaIds = cinema.screens.flatMap((screen) => screen.showtimes.map((show) => show.id));
            const cinemaExpanded = expandedShowtimeCinemas.includes(cinema.id);
            return <section className="showtime-hierarchy-cinema" key={cinema.id}><div className="showtime-hierarchy-heading"><TriStateCheckbox ids={cinemaIds} selectedIds={selectedShowtimeIds} onToggle={applyShowtimeSelection} label={<><strong>{cinema.name}</strong><small>{cinemaIds.length} showtime(s)</small></>} /><button className="button button-small button-quiet" type="button" aria-expanded={cinemaExpanded} onClick={() => toggleShowtimeExpand(cinema.id, "cinema")}>{cinemaExpanded ? "Collapse" : "Expand"}</button></div>{cinemaExpanded && cinema.screens.map((screen) => {
              const screenExpanded = expandedShowtimeScreens.includes(screen.id);
              const screenIds = screen.showtimes.map((show) => show.id);
              return <section className="showtime-hierarchy-screen" key={screen.id}><div className="showtime-hierarchy-heading"><TriStateCheckbox ids={screenIds} selectedIds={selectedShowtimeIds} onToggle={applyShowtimeSelection} label={<><strong>{screen.name}</strong><small>{screenIds.length} showtime(s)</small></>} /><button className="button button-small button-quiet" type="button" aria-expanded={screenExpanded} onClick={() => toggleShowtimeExpand(screen.id, "screen")}>{screenExpanded ? "Collapse" : "Expand"}</button></div>{screenExpanded && screen.showtimes.map((show) => { const status = showAvailability(show); return <div className="showtime-hierarchy-row" key={show.id}><TriStateCheckbox ids={[show.id]} selectedIds={selectedShowtimeIds} onToggle={applyShowtimeSelection} label={<><span><strong>{formatDateTime(show.start_at)}</strong><small>{Number(show.seat_count || 0)} seats · {Number(show.reservation_count || 0)} reservation(s)</small></span><span className={`availability-tag status-${status}`}>{availabilityLabel(status)}</span></>} /><button className="button button-small button-danger" type="button" onClick={() => changeStatus(show, "cancelled")}>Cancel</button></div>; })}</section>;
            })}</section>;
          })}</section>;
        }) : <p className="empty-screenings-cell">No scheduled showtimes match these filters.</p>}</div>
      </div>
    </section>
  </>;
}

