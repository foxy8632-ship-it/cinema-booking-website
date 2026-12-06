ALTER TABLE showtime_seats
  ADD COLUMN layout_active TINYINT(1) NOT NULL DEFAULT 1 AFTER category_color;
