USE cinema_booking;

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

