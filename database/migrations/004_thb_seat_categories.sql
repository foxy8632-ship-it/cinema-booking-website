USE cinema_booking;

-- Run once when changing the demo database from MMK-style prices to THB.
-- This is a simple 100:1 demo-scale conversion, not a live exchange-rate conversion.
ALTER TABLE showtime_seats
  MODIFY COLUMN category ENUM('Gold', 'ODC', 'Box', 'Normal', 'Honey Moon', 'Opera Chair') NOT NULL DEFAULT 'ODC';

UPDATE showtime_seats
SET category = CASE category
  WHEN 'Gold' THEN 'Opera Chair'
  WHEN 'ODC' THEN 'Normal'
  WHEN 'Box' THEN 'Honey Moon'
  ELSE category
END;

ALTER TABLE showtime_seats
  MODIFY COLUMN category ENUM('Normal', 'Honey Moon', 'Opera Chair') NOT NULL DEFAULT 'Normal';

UPDATE showtime_seats SET price = ROUND(price / 100, 2);
UPDATE booking_seats SET price_snapshot = ROUND(price_snapshot / 100, 2);
UPDATE bookings SET total_amount = ROUND(total_amount / 100, 2);
UPDATE payments SET amount = ROUND(amount / 100, 2);
