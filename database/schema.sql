CREATE DATABASE IF NOT EXISTS cinema_booking
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE cinema_booking;

CREATE TABLE IF NOT EXISTS cinemas (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  city VARCHAR(100) NOT NULL DEFAULT '',
  address VARCHAR(255) NOT NULL DEFAULT '',
  photo_url VARCHAR(500) NULL,
  display_order INT UNSIGNED NOT NULL DEFAULT 0,
  status ENUM('active', 'inactive') NOT NULL DEFAULT 'active',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_cinema_name_city (name, city),
  KEY idx_cinemas_public (status, display_order, city, name)
);

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  fullname VARCHAR(120) NOT NULL,
  email VARCHAR(190) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('admin', 'customer', 'cinema_staff') NOT NULL DEFAULT 'customer',
  status ENUM('active', 'disabled') NOT NULL DEFAULT 'active',
  assigned_cinema_id BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_role_status (role, status),
  CONSTRAINT fk_users_assigned_cinema FOREIGN KEY (assigned_cinema_id)
    REFERENCES cinemas(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS movies (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(180) NOT NULL,
  slug VARCHAR(190) NOT NULL,
  synopsis TEXT NULL,
  genre VARCHAR(100) NOT NULL DEFAULT '',
  language VARCHAR(80) NOT NULL DEFAULT '',
  runtime_minutes SMALLINT UNSIGNED NULL,
  age_rating VARCHAR(20) NOT NULL DEFAULT '',
  poster_url VARCHAR(500) NULL,
  poster_crop_x TINYINT UNSIGNED NOT NULL DEFAULT 50,
  poster_crop_y TINYINT UNSIGNED NOT NULL DEFAULT 50,
  poster_zoom TINYINT UNSIGNED NOT NULL DEFAULT 100,
  trailer_url VARCHAR(500) NULL,
  release_status ENUM('now_showing', 'upcoming') NOT NULL DEFAULT 'upcoming',
  display_order INT UNSIGNED NOT NULL DEFAULT 0,
  status ENUM('draft', 'published', 'archived') NOT NULL DEFAULT 'draft',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_movies_slug (slug),
  KEY idx_movies_public (status, release_status, display_order, title),
  KEY idx_movies_release_order (release_status, display_order, created_at)
);

CREATE TABLE IF NOT EXISTS auditoriums (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  cinema_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(100) NOT NULL,
  screen_type VARCHAR(40) NOT NULL DEFAULT 'custom',
  status ENUM('active', 'inactive') NOT NULL DEFAULT 'active',
  UNIQUE KEY uq_auditorium_name (cinema_id, name),
  CONSTRAINT fk_auditoriums_cinema FOREIGN KEY (cinema_id)
    REFERENCES cinemas(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS screen_types (
  id VARCHAR(40) NOT NULL PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_screen_type_name (name)
);

INSERT IGNORE INTO screen_types (id, name) VALUES
  ('4dx', '4DX'),
  ('gls', 'GLS'),
  ('screen-x', 'Screen X'),
  ('led', 'LED'),
  ('dolby-atmos', 'Dolby Atmos'),
  ('vip-cinema', 'VIP Cinema'),
  ('custom', 'Normal screen');

CREATE TABLE IF NOT EXISTS auditorium_seat_layouts (
  auditorium_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  layout_json LONGTEXT NOT NULL,
  updated_by_user_id BIGINT UNSIGNED NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_seat_layout_auditorium FOREIGN KEY (auditorium_id) REFERENCES auditoriums(id) ON DELETE CASCADE,
  CONSTRAINT fk_seat_layout_user FOREIGN KEY (updated_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS seat_layout_presets (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  layout_json LONGTEXT NOT NULL,
  created_by_user_id BIGINT UNSIGNED NULL,
  updated_by_user_id BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_seat_layout_preset_name (name),
  CONSTRAINT fk_seat_layout_preset_created_by FOREIGN KEY (created_by_user_id)
    REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_seat_layout_preset_updated_by FOREIGN KEY (updated_by_user_id)
    REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS showtimes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  movie_id BIGINT UNSIGNED NOT NULL,
  cinema_id BIGINT UNSIGNED NOT NULL,
  auditorium_id BIGINT UNSIGNED NOT NULL,
  start_at DATETIME NOT NULL,
  end_at DATETIME NOT NULL,
  status ENUM('scheduled', 'cancelled', 'completed') NOT NULL DEFAULT 'scheduled',
  public_visibility TINYINT(1) NOT NULL DEFAULT 1,
  manual_booking_enabled TINYINT(1) NOT NULL DEFAULT 1,
  announcement_at DATETIME NULL,
  booking_opens_at DATETIME NULL,
  booking_closes_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_showtimes_lookup (movie_id, cinema_id, start_at, status),
  KEY idx_showtimes_upcoming (status, start_at),
  CONSTRAINT fk_showtimes_movie FOREIGN KEY (movie_id)
    REFERENCES movies(id) ON DELETE RESTRICT,
  CONSTRAINT fk_showtimes_cinema FOREIGN KEY (cinema_id)
    REFERENCES cinemas(id) ON DELETE RESTRICT,
  CONSTRAINT fk_showtimes_auditorium FOREIGN KEY (auditorium_id)
    REFERENCES auditoriums(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS bookings (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  reference CHAR(20) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  showtime_id BIGINT UNSIGNED NOT NULL,
  created_by_user_id BIGINT UNSIGNED NULL,
  status ENUM('pending', 'paid', 'cancelled', 'expired', 'checked_in') NOT NULL DEFAULT 'pending',
  total_amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  promo_code VARCHAR(30) NULL,
  discount_amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  expires_at DATETIME NULL,
  cancel_reason VARCHAR(500) NULL,
  checked_in_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_bookings_reference (reference),
  KEY idx_bookings_user_created (user_id, created_at),
  KEY idx_bookings_showtime_status (showtime_id, status),
  KEY idx_bookings_sweep (status, expires_at),
  CONSTRAINT fk_bookings_user FOREIGN KEY (user_id)
    REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_bookings_created_by FOREIGN KEY (created_by_user_id)
    REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_bookings_showtime FOREIGN KEY (showtime_id)
    REFERENCES showtimes(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS showtime_seats (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  showtime_id BIGINT UNSIGNED NOT NULL,
  row_label VARCHAR(4) NOT NULL,
  layout_row SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  seat_number SMALLINT UNSIGNED NOT NULL,
  layout_column SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  category VARCHAR(40) NOT NULL DEFAULT 'Normal',
  category_color CHAR(7) NOT NULL DEFAULT '#58616f',
  layout_active TINYINT(1) NOT NULL DEFAULT 1,
  price DECIMAL(10,2) NOT NULL,
  status ENUM('available', 'held', 'booked') NOT NULL DEFAULT 'available',
  hold_booking_id BIGINT UNSIGNED NULL,
  hold_expires_at DATETIME NULL,
  UNIQUE KEY uq_showtime_seat (showtime_id, row_label, seat_number),
  KEY idx_seats_status (showtime_id, status, hold_expires_at),
  KEY idx_seats_sweep (status, hold_expires_at),
  CONSTRAINT fk_seats_showtime FOREIGN KEY (showtime_id)
    REFERENCES showtimes(id) ON DELETE RESTRICT,
  CONSTRAINT fk_seats_hold_booking FOREIGN KEY (hold_booking_id)
    REFERENCES bookings(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS showtime_seat_layouts (
  showtime_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  layout_json LONGTEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_showtime_seat_layout_showtime FOREIGN KEY (showtime_id)
    REFERENCES showtimes(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS booking_seats (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  booking_id BIGINT UNSIGNED NOT NULL,
  seat_id BIGINT UNSIGNED NOT NULL,
  price_snapshot DECIMAL(10,2) NOT NULL,
  UNIQUE KEY uq_booking_seat (booking_id, seat_id),
  CONSTRAINT fk_booking_seats_booking FOREIGN KEY (booking_id)
    REFERENCES bookings(id) ON DELETE RESTRICT,
  CONSTRAINT fk_booking_seats_seat FOREIGN KEY (seat_id)
    REFERENCES showtime_seats(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS payments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  booking_id BIGINT UNSIGNED NOT NULL,
  provider VARCHAR(40) NOT NULL DEFAULT 'demo',
  status ENUM('pending', 'verifying', 'paid', 'refund_pending', 'refunded', 'failed') NOT NULL DEFAULT 'pending',
  amount DECIMAL(10,2) NOT NULL,
  transaction_ref VARCHAR(120) NULL,
  payer_ref VARCHAR(40) NULL,
  verified_by_user_id BIGINT UNSIGNED NULL,
  paid_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_payment_booking (booking_id),
  KEY idx_payments_status (status, created_at),
  CONSTRAINT fk_payments_booking FOREIGN KEY (booking_id)
    REFERENCES bookings(id) ON DELETE RESTRICT,
  CONSTRAINT fk_payments_verifier FOREIGN KEY (verified_by_user_id)
    REFERENCES users(id) ON DELETE SET NULL
);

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

CREATE TABLE IF NOT EXISTS refund_decisions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  payment_id BIGINT UNSIGNED NOT NULL,
  decision ENUM('approved', 'declined') NOT NULL,
  decided_by_user_id BIGINT UNSIGNED NULL,
  note VARCHAR(500) NULL,
  decided_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_refund_decision_payment (payment_id),
  CONSTRAINT fk_refund_decision_payment FOREIGN KEY (payment_id)
    REFERENCES payments(id) ON DELETE CASCADE,
  CONSTRAINT fk_refund_decision_user FOREIGN KEY (decided_by_user_id)
    REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS reviews (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  movie_id BIGINT UNSIGNED NOT NULL,
  booking_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  stars TINYINT UNSIGNED NOT NULL,
  comment VARCHAR(1200) NOT NULL DEFAULT '',
  status ENUM('published', 'hidden') NOT NULL DEFAULT 'published',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_review_booking (booking_id),
  CONSTRAINT chk_review_stars CHECK (stars BETWEEN 1 AND 5),
  CONSTRAINT fk_reviews_movie FOREIGN KEY (movie_id) REFERENCES movies(id) ON DELETE RESTRICT,
  CONSTRAINT fk_reviews_booking FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE RESTRICT,
  CONSTRAINT fk_reviews_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  actor_user_id BIGINT UNSIGNED NULL,
  action VARCHAR(100) NOT NULL,
  resource_type VARCHAR(80) NOT NULL,
  resource_id VARCHAR(80) NOT NULL DEFAULT '',
  details_json JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_audit_created (created_at),
  CONSTRAINT fk_audit_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
);

