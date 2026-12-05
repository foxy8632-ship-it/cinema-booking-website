USE cinema_booking;

-- Run once for databases created before the Admin movie ordering controls were added.
ALTER TABLE movies
  ADD COLUMN display_order INT UNSIGNED NOT NULL DEFAULT 0 AFTER release_status,
  DROP INDEX idx_movies_public,
  ADD KEY idx_movies_public (status, release_status, display_order, title),
  ADD KEY idx_movies_release_order (release_status, display_order, created_at);
