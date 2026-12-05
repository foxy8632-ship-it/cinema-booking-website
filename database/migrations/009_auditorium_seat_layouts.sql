USE cinema_booking;
-- A seat layout belongs to a screen and is copied into new showtimes.
CREATE TABLE IF NOT EXISTS auditorium_seat_layouts (
 auditorium_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
 layout_json LONGTEXT NOT NULL,
 updated_by_user_id BIGINT UNSIGNED NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CONSTRAINT fk_seat_layout_auditorium FOREIGN KEY (auditorium_id) REFERENCES auditoriums(id) ON DELETE CASCADE,
 CONSTRAINT fk_seat_layout_user FOREIGN KEY (updated_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);
ALTER TABLE showtime_seats ADD COLUMN layout_row SMALLINT UNSIGNED NOT NULL DEFAULT 0 AFTER row_label;
ALTER TABLE showtime_seats ADD COLUMN layout_column SMALLINT UNSIGNED NOT NULL DEFAULT 0 AFTER seat_number;
ALTER TABLE showtime_seats ADD COLUMN category_color CHAR(7) NOT NULL DEFAULT '#58616f' AFTER category;

