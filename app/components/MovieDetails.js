"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatDateTime, formatMoney, parseCinemaDateTime } from "@/lib/format";
import { posterCropStyle } from "@/lib/poster-crop";
import CinemaPhoto from "@/app/components/CinemaPhoto";
import { readApiResponse } from "@/lib/api-response";
import { SCREEN_PRESETS } from "@/lib/screen-presets";

const SCREEN_FILTER_ORDER = ["IMAX", "4DX", "LED", "Dolby Atmos", "GLS", "Screen X", "VIP Cinema", "Normal screen"];

function parseShowtimeDate(value) {
  return parseCinemaDateTime(value);
}

function getShowDateKey(value) {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const date = parseShowtimeDate(value);
  if (!date) return "";
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function getScreenFilterLabel(show) {
  const name = String(show.auditorium_name || "").trim();
  const catalogName = String(show.screen_type_name || "").trim();
  const preset = SCREEN_PRESETS.find((item) => item.id === show.screen_type && item.id !== "custom");
  if (catalogName && catalogName !== (preset?.label || "Normal screen")) return catalogName;
  if (/\bimax\b/i.test(name)) return "IMAX";
  if (/\bdolby\s+atmos\b/i.test(name)) return "Dolby Atmos";
  const normalizedName = name.toLocaleLowerCase().replace(/[^a-z0-9]+/g, "");
  const namedPreset = SCREEN_PRESETS.find((item) => item.id !== "custom" && item.label.toLocaleLowerCase().replace(/[^a-z0-9]+/g, "") === normalizedName);
  if (namedPreset) return namedPreset.label;
  if (catalogName) return catalogName;
  if (preset) return preset.label;
  return namedPreset?.label || "Normal screen";
}

export default function MovieDetails({ movieId }) {
  const [movie, setMovie] = useState(null);
  const [shows, setShows] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [error, setError] = useState("");
  const [showtimesError, setShowtimesError] = useState("");
  const [posterFailed, setPosterFailed] = useState(false);
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedMonth, setSelectedMonth] = useState("");
  const [cinemaSearch, setCinemaSearch] = useState("");
  const [selectedScreenTypes, setSelectedScreenTypes] = useState([]);
  const [showScreenFilters, setShowScreenFilters] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch("/api/movies/" + movieId).then((r) =>
        readApiResponse(r, "Could not load this movie.")
      ),
      fetch("/api/movies/" + movieId + "/showtimes")
        .then((r) => readApiResponse(r, "Showtimes are unavailable."))
        .then((data) => ({ data }))
        .catch((error) => ({ error })),
      fetch("/api/movies/" + movieId + "/reviews")
        .then((r) => readApiResponse(r, "Reviews are unavailable."))
        .then((d) => d.reviews || [])
        .catch(() => []),
    ])
      .then(([movieData, showResult, reviewData]) => {
        setError("");
        setMovie(movieData.movie);
        const nextShows = showResult.data?.showtimes || [];
        setShows(nextShows);
        const firstDate = String(nextShows[0]?.screening_date || getShowDateKey(nextShows[0]?.start_at));
        setSelectedDate(firstDate);
        setSelectedMonth(firstDate.slice(0, 7));
        setShowtimesError(showResult.error?.message || "");
        setCinemaSearch("");
        setSelectedScreenTypes([]);
        setReviews(reviewData);
        setPosterFailed(false);
      })
      .catch((err) => setError(err.message || "Could not load this movie."));
  }, [movieId]);

  const availableDates = [...new Set(shows.map((show) => String(show.screening_date || getShowDateKey(show.start_at))).filter(Boolean))].sort();
  const availableMonths = [...new Set(availableDates.map((date) => date.slice(0, 7)))];
  const activeMonth = availableMonths.includes(selectedMonth) ? selectedMonth : availableMonths[0] || "";
  const visibleMonthDates = availableDates.filter((date) => date.slice(0, 7) === activeMonth);
  const showtimeCountsByDate = new Map();
  for (const show of shows) {
    const date = String(show.screening_date || getShowDateKey(show.start_at));
    const stats = showtimeCountsByDate.get(date) || { total: 0, bookable: 0 };
    stats.total += 1;
    if (Number(show.can_book) === 1) stats.bookable += 1;
    showtimeCountsByDate.set(date, stats);
  }
  const activeDate = availableDates.includes(selectedDate) ? selectedDate : availableDates[0] || "";
  const screenOptions = [...new Set(shows.map(getScreenFilterLabel))].sort((a, b) => {
    const aOrder = SCREEN_FILTER_ORDER.indexOf(a);
    const bOrder = SCREEN_FILTER_ORDER.indexOf(b);
    return (aOrder < 0 ? SCREEN_FILTER_ORDER.length : aOrder) - (bOrder < 0 ? SCREEN_FILTER_ORDER.length : bOrder) || a.localeCompare(b);
  });
  const filteredShows = shows.filter((show) => {
    const matchesDate = String(show.screening_date || getShowDateKey(show.start_at)) === activeDate;
    const query = cinemaSearch.trim().toLocaleLowerCase();
    const matchesCinema = !query || [show.cinema_name, show.city, show.auditorium_name].some((value) => String(value || "").toLocaleLowerCase().includes(query));
    const matchesScreen = !selectedScreenTypes.length || selectedScreenTypes.includes(getScreenFilterLabel(show));
    return matchesDate && matchesCinema && matchesScreen;
  });
  const activeDateObject = activeDate ? new Date(`${activeDate}T12:00:00+07:00`) : null;
  const todayKey = getShowDateKey(new Date());
  const hasFilters = Boolean(cinemaSearch.trim() || selectedScreenTypes.length || (activeDate && activeDate !== availableDates[0]));

  function resetShowtimeFilters() {
    setSelectedDate(availableDates[0] || "");
    setSelectedMonth(availableMonths[0] || "");
    setCinemaSearch("");
    setSelectedScreenTypes([]);
  }

  function moveShowtimeMonth(offset) {
    const index = availableMonths.indexOf(activeMonth);
    const nextMonth = availableMonths[index + offset];
    if (!nextMonth) return;
    setSelectedMonth(nextMonth);
    const firstVisibleDate = availableDates.find((date) => date.slice(0, 7) === nextMonth);
    if (firstVisibleDate) setSelectedDate(firstVisibleDate);
  }

  function toggleScreenFilter(label) {
    setSelectedScreenTypes((current) => current.includes(label) ? current.filter((value) => value !== label) : [...current, label]);
  }

  if (error) return <div className="page-wrap"><div className="notice notice-error">{error}</div><Link className="text-link" href="/movies">Back to movies</Link></div>;
  if (!movie) return <div className="page-wrap"><p className="muted">Loading movie...</p></div>;

  return (
    <div className="page-wrap movie-detail-page">
      <Link className="back-link" href="/movies">← All movies</Link>
      <div className="movie-detail-grid">
        <div className="detail-poster">{movie.poster_url && !posterFailed ? <img src={movie.poster_url} alt={`${movie.title} poster`} style={posterCropStyle(movie)} onError={() => setPosterFailed(true)} /> : <span>{movie.title.slice(0, 1)}</span>}</div>
        <div className="detail-copy">
          <p className="eyebrow">{movie.release_status === "now_showing" ? "NOW SHOWING" : "COMING SOON"}</p>
          <h1>{movie.title}</h1>
          <p className="detail-meta">{[movie.genre, movie.language, movie.runtime_minutes ? `${movie.runtime_minutes} min` : null, movie.age_rating].filter(Boolean).join(" · ")}</p>
          <section className="movie-description"><p className="eyebrow">DESCRIPTION</p><p className="synopsis">{movie.synopsis || "Movie details will be added by the cinema team."}</p></section>
          {movie.trailer_url && <a className="text-link" href={movie.trailer_url} target="_blank" rel="noreferrer">Watch trailer ↗</a>}
          <section className="showtimes-block">
            <div className="section-heading compact"><div><p className="eyebrow">PLAN YOUR VISIT</p><h2>Choose a showtime</h2></div></div>
            {showtimesError ? <div className="notice notice-error">{showtimesError}</div> : shows.length ? <>
              <div className="showtime-filters">
                <div className="showtime-date-heading">
                  <div className="showtime-month-controls"><button type="button" className="showtime-month-arrow" aria-label="Previous month with screenings" disabled={availableMonths.indexOf(activeMonth) <= 0} onClick={() => moveShowtimeMonth(-1)}>‹</button><span>{activeMonth ? new Date(`${activeMonth}-01T12:00:00+07:00`).toLocaleDateString([], { month: "short", year: "numeric", timeZone: "Asia/Bangkok" }).toLocaleUpperCase() : "DATES"}</span><button type="button" className="showtime-month-arrow" aria-label="Next month with screenings" disabled={!activeMonth || availableMonths.indexOf(activeMonth) >= availableMonths.length - 1} onClick={() => moveShowtimeMonth(1)}>›</button></div>
                  {hasFilters && <button type="button" className="showtime-reset" onClick={resetShowtimeFilters}>Reset all</button>}
                </div>
                <div className="showtime-date-strip" role="group" aria-label="Choose a showtime date">
                  {visibleMonthDates.map((dateKey) => {
                    const date = new Date(`${dateKey}T12:00:00+07:00`);
                    const isToday = dateKey === todayKey;
                    const label = isToday ? "Today" : date.toLocaleDateString([], { weekday: "short", timeZone: "Asia/Bangkok" });
                    const dayStats = showtimeCountsByDate.get(dateKey) || { total: 0, bookable: 0 };
                    const unavailable = dayStats.bookable === 0;
                    return <button type="button" key={dateKey} className={`showtime-date-chip${activeDate === dateKey ? " active" : ""}${unavailable ? " unavailable" : ""}`} aria-pressed={activeDate === dateKey} aria-label={`${label}, ${date.toLocaleDateString([], { month: "long", day: "numeric", year: "numeric", timeZone: "Asia/Bangkok" })}${unavailable ? ", no bookable showtimes" : `, ${dayStats.bookable} bookable showtimes`}`} onClick={() => setSelectedDate(dateKey)}>
                      <span>{label}{unavailable && <svg className="showtime-date-lock" aria-hidden="true" viewBox="0 0 16 16"><rect x="3" y="7" width="10" height="8" rx="2"/><path d="M5 7V5a3 3 0 0 1 6 0v2"/></svg>}</span><strong>{Number(dateKey.slice(-2))}</strong>
                    </button>;
                  })}
                </div>
                <div className="showtime-search-row">
                  <label className="showtime-search" htmlFor="cinema-showtime-search">
                    <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></svg>
                    <input id="cinema-showtime-search" type="search" value={cinemaSearch} onChange={(event) => setCinemaSearch(event.target.value)} placeholder="Search cinema" />
                  </label>
                  <button type="button" className="showtime-filter-toggle" aria-label={showScreenFilters ? "Hide screen filters" : "Show screen filters"} aria-expanded={showScreenFilters} onClick={() => setShowScreenFilters((value) => !value)}>
                    <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 6h16M7 12h10m-7 6h4"/></svg>
                  </button>
                </div>
                {showScreenFilters && <div className="showtime-screen-filters" role="group" aria-label="Filter by screen type">
                  {screenOptions.map((label) => <button type="button" key={label} className={`showtime-screen-chip${selectedScreenTypes.includes(label) ? " active" : ""}`} aria-pressed={selectedScreenTypes.includes(label)} onClick={() => toggleScreenFilter(label)}>{label}</button>)}
                </div>}
                <p className="showtime-result-count" aria-live="polite">{filteredShows.length} {filteredShows.length === 1 ? "showtime" : "showtimes"}{activeDateObject ? ` on ${activeDateObject.toLocaleDateString([], { month: "short", day: "numeric", timeZone: "Asia/Bangkok" })}` : ""}</p>
              </div>
              {filteredShows.length ? <div className="showtime-list">{filteredShows.map((show) => {
                const canBook = Number(show.can_book) === 1;
                const availabilityLabel = show.availability_status === "announced" ? "Booking not open yet" : show.availability_status === "booking_closed" ? "Booking closed" : "Booking open";
                return <article className="showtime-card" key={show.id}>
                  <div className="showtime-location"><CinemaPhoto url={show.cinema_photo_url} alt="" className="showtime-cinema-photo" /><div className="showtime-location-copy"><strong>{show.cinema_name}</strong><span>{show.city} · {show.auditorium_name} · {getScreenFilterLabel(show)}</span><span>{formatDateTime(show.start_at)}</span>{!canBook && <small className="showtime-availability-note">{availabilityLabel}{show.availability_status === "announced" && show.booking_opens_at ? ` · Opens ${formatDateTime(show.booking_opens_at)}` : ""}</small>}</div></div>
                  <div className="showtime-action"><span>From {formatMoney(show.min_price)}</span>{canBook ? <Link className="button button-small" href={`/book/${show.id}`}>Select seats</Link> : <span className="showtime-availability-badge">{availabilityLabel}</span>}</div>
                </article>;
              })}</div> : <div className="empty-state compact-empty"><strong>No showtimes match these filters.</strong><span>Choose another date or clear your cinema and screen filters.</span>{hasFilters && <button type="button" className="button button-quiet button-small" onClick={resetShowtimeFilters}>Reset filters</button>}</div>}
            </> : <div className="empty-state compact-empty"><strong>No showtimes are available.</strong><span>Check back after the cinema publishes a schedule.</span></div>}
          </section>
        </div>
      </div>
      <section className="public-reviews"><div className="section-heading"><div><p className="eyebrow">GUEST RATINGS</p><h2>Reviews</h2></div></div>{reviews.length ? <div className="review-grid">{reviews.map((review, index) => <article className="review-card" key={`${review.fullname}-${index}`}><div><strong>{review.fullname}</strong><span>{"★".repeat(review.stars)}{"☆".repeat(5 - review.stars)}</span></div><p>{review.comment || "Rated this movie."}</p></article>)}</div> : <p className="muted">No reviews yet. Book a show and share your thoughts after watching.</p>}</section>
    </div>
  );
}
