USE cinema_booking;

-- Run once on an existing database (fresh installs already get this from schema.sql).
-- 1) Payment methods/verification, 2) promo codes, 3) lighter hold-sweep and lookup indexes.

ALTER TABLE payments
  MODIFY COLUMN status ENUM('pending', 'verifying', 'paid', 'refund_pending', 'refunded', 'failed') NOT NULL DEFAULT 'pending',
  ADD COLUMN payer_ref VARCHAR(40) NULL AFTER transaction_ref,
  ADD COLUMN verified_by_user_id BIGINT UNSIGNED NULL AFTER payer_ref,
  ADD COLUMN paid_at DATETIME NULL AFTER verified_by_user_id,
  ADD KEY idx_payments_status (status, created_at),
  ADD CONSTRAINT fk_payments_verifier FOREIGN KEY (verified_by_user_id) REFERENCES users(id) ON DELETE SET NULL;

UPDATE payments SET paid_at = created_at WHERE status IN ('paid', 'refund_pending', 'refunded') AND paid_at IS NULL;

ALTER TABLE bookings
  ADD COLUMN promo_code VARCHAR(30) NULL AFTER total_amount,
  ADD COLUMN discount_amount DECIMAL(10,2) NOT NULL DEFAULT 0 AFTER promo_code,
  ADD KEY idx_bookings_sweep (status, expires_at);

ALTER TABLE showtime_seats ADD KEY idx_seats_sweep (status, hold_expires_at);
ALTER TABLE showtimes ADD KEY idx_showtimes_upcoming (status, start_at);

CREATE TABLE IF NOT EXISTS promo_codes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(30) NOT NULL,
  discount_type ENUM('percent', 'fixed') NOT NULL DEFAULT 'percent',
  discount_value DECIMAL(10,2) NOT NULL,
  min_amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  max_uses INT UNSIGNED NULL,
  used_count INT UNSIGNED NOT NULL DEFAULT 0,
  expires_at DATETIME NULL,
  status ENUM('active', 'disabled') NOT NULL DEFAULT 'active',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_promo_code (code)
);
