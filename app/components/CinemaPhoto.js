"use client";

import { useState } from "react";

export default function CinemaPhoto({ url, alt = "", className = "cinema-photo" }) {
  const [failedUrl, setFailedUrl] = useState("");
  const hasImage = Boolean(url) && failedUrl !== url;

  return <div className={className}>
    <span className="cinema-photo-fallback" aria-hidden="true">◉</span>
    {hasImage && <img src={url} alt={alt} onError={() => setFailedUrl(url)} />}
  </div>;
}
