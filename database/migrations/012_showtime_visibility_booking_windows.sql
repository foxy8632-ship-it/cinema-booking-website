USE cinema_booking;

ALTER TABLE showtimes
  ADD COLUMN public_visibility TINYINT(1) NOT NULL DEFAULT 1,
  ADD COLUMN manual_booking_enabled TINYINT(1) NOT NULL DEFAULT 1,
  ADD COLUMN announcement_at DATETIME NULL,
  ADD COLUMN booking_opens_at DATETIME NULL,
  ADD COLUMN booking_closes_at DATETIME NULL;

