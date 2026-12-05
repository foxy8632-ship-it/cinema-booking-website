function boundedInteger(value, fallback, min, max) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.round(Math.min(max, Math.max(min, parsed)));
}

export function normalizePosterCrop(input = {}) {
  return {
    poster_crop_x: boundedInteger(input.poster_crop_x, 50, 0, 100),
    poster_crop_y: boundedInteger(input.poster_crop_y, 50, 0, 100),
    poster_zoom: boundedInteger(input.poster_zoom, 100, 100, 200),
  };
}

export function posterCropStyle(movie = {}) {
  const { poster_crop_x: x, poster_crop_y: y, poster_zoom: zoom } = normalizePosterCrop(movie);
  return {
    objectPosition: `${x}% ${y}%`,
    objectFit: "contain",
    transform: `scale(${zoom / 100})`,
    transformOrigin: `${x}% ${y}%`,
  };
}
