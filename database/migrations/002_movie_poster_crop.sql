USE cinema_booking;

-- Run once for databases created before poster framing controls were added.
ALTER TABLE movies
  ADD COLUMN poster_crop_x TINYINT UNSIGNED NOT NULL DEFAULT 50 AFTER poster_url,
  ADD COLUMN poster_crop_y TINYINT UNSIGNED NOT NULL DEFAULT 50 AFTER poster_crop_x,
  ADD COLUMN poster_zoom TINYINT UNSIGNED NOT NULL DEFAULT 100 AFTER poster_crop_y;
