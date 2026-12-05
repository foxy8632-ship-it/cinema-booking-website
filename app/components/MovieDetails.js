"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatDateTime, formatMoney } from "@/lib/format";
import { posterCropStyle } from "@/lib/poster-crop";
import CinemaPhoto from "@/app/components/CinemaPhoto";
import { readApiResponse } from "@/lib/api-response";

export default function MovieDetails({ movieId }) {
  const [movie, setMovie] = useState(null);
  const [shows, setShows] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [error, setError] = useState("");
  const [showtimesError, setShowtimesError] = useState("");
  const [posterFailed, setPosterFailed] = useState(false);

  useEffect(() => {
    setError("");
    setShowtimesError("");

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
        setMovie(movieData.movie);
        setShows(showResult.data?.showtimes || []);
        setShowtimesError(showResult.error?.message || "");
        setReviews(reviewData);
        setPosterFailed(false);
      })
      .catch((err) => setError(err.message || "Could not load this movie."));
  }, [movieId]);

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
            {showtimesError ? <div className="notice notice-error">{showtimesError}</div> : shows.length ? <div className="showtime-list">{shows.map((show) => (
              <article className="showtime-card" key={show.id}>
                <div className="showtime-location"><CinemaPhoto url={show.cinema_photo_url} alt="" className="showtime-cinema-photo" /><div className="showtime-location-copy"><strong>{show.cinema_name}</strong><span>{show.city} · {show.auditorium_name}</span><span>{formatDateTime(show.start_at)}</span></div></div>
                <div className="showtime-action"><span>From {formatMoney(show.min_price)}</span><Link className="button button-small" href={`/book/${show.id}`}>Select seats</Link></div>
              </article>
            ))}</div> : <div className="empty-state compact-empty"><strong>No showtimes are available.</strong><span>Check back after the cinema publishes a schedule.</span></div>}
          </section>
        </div>
      </div>
      <section className="public-reviews"><div className="section-heading"><div><p className="eyebrow">GUEST RATINGS</p><h2>Reviews</h2></div></div>{reviews.length ? <div className="review-grid">{reviews.map((review, index) => <article className="review-card" key={`${review.fullname}-${index}`}><div><strong>{review.fullname}</strong><span>{"★".repeat(review.stars)}{"☆".repeat(5 - review.stars)}</span></div><p>{review.comment || "Rated this movie."}</p></article>)}</div> : <p className="muted">No reviews yet. Book a show and share your thoughts after watching.</p>}</section>
    </div>
  );
}

