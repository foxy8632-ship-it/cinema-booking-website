USE cinema_booking;

-- Run once to store the screen technology and allow the seat categories used by screen presets.
ALTER TABLE auditoriums
  ADD COLUMN screen_type VARCHAR(40) NOT NULL DEFAULT 'custom' AFTER name;

UPDATE auditoriums SET screen_type = CASE LOWER(TRIM(name))
  WHEN '4dx' THEN '4dx'
  WHEN 'gls' THEN 'gls'
  WHEN 'screen x' THEN 'screen-x'
  WHEN 'led' THEN 'led'
  WHEN 'dolby atmos' THEN 'dolby-atmos'
  WHEN 'vip cinema' THEN 'vip-cinema'
  ELSE 'custom'
END;

ALTER TABLE showtime_seats
  MODIFY COLUMN category VARCHAR(40) NOT NULL DEFAULT 'Normal';
