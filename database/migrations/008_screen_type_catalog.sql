USE cinema_booking;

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

