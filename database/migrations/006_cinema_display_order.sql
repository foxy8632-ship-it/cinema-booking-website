-- Run once to support persisted ordering of cinemas in the public catalog.
ALTER TABLE cinemas
  ADD COLUMN display_order INT UNSIGNED NOT NULL DEFAULT 0 AFTER photo_url,
  ADD KEY idx_cinemas_public (status, display_order, city, name);
