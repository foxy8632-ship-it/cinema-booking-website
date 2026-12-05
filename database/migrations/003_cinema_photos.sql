USE cinema_booking;

-- Run once for databases created before cinema photos were added.
ALTER TABLE cinemas
  ADD COLUMN photo_url VARCHAR(500) NULL AFTER address;
