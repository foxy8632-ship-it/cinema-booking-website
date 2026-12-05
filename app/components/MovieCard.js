"use client";

import Link from "next/link";
import { useState } from "react";
import { posterCropStyle } from "@/lib/poster-crop";

export default function MovieCard({ movie }) {
  const [failedUrl, setFailedUrl] = useState("");
  const imageFailed = failedUrl === movie.poster_url;
  const initials = movie.title.split(/\s+/).slice(0, 2).map((part) => part[0]).join("");
  return (
    <article className="movie-card">
      <Link href={`/movies/${movie.id}`} className="movie-poster" aria-label={`View ${movie.title}`}>
        {movie.poster_url && !imageFailed ? <img src={movie.poster_url} alt={`${movie.title} poster`} style={posterCropStyle(movie)} onError={() => setFailedUrl(movie.poster_url)} /> : <span>{initials}</span>}
        <span className="poster-badge">{movie.release_status === "now_showing" ? "NOW SHOWING" : "COMING SOON"}</span>
      </Link>
      <div className="movie-card-body">
        <div className="movie-meta">{movie.genre || "Cinema"} {movie.runtime_minutes ? `· ${movie.runtime_minutes} min` : ""}</div>
        <h3><Link href={`/movies/${movie.id}`}>{movie.title}</Link></h3>
        <p>{movie.language || "Language to be announced"}</p>
        <Link className="text-link" href={`/movies/${movie.id}`}>View details <span aria-hidden="true">↗</span></Link>
      </div>
    </article>
  );
}
