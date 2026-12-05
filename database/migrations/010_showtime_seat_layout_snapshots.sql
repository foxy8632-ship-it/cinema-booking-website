USE cinema_booking;

-- New showtimes retain their own visual layout snapshot. Existing seat rows and
-- booking references are not rewritten when an auditorium template changes.
CREATE TABLE IF NOT EXISTS showtime_seat_layouts (
  showtime_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  layout_json LONGTEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_showtime_seat_layout_showtime FOREIGN KEY (showtime_id)
    REFERENCES showtimes(id) ON DELETE CASCADE
);

