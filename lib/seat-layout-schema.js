import { pool } from "@/lib/db";
let ready;
export async function ensureSeatLayoutSchema(){
 if(!ready){ready=(async()=>{
  await pool.execute(`CREATE TABLE IF NOT EXISTS auditorium_seat_layouts (
   auditorium_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
   layout_json LONGTEXT NOT NULL,
   updated_by_user_id BIGINT UNSIGNED NULL,
   updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
   CONSTRAINT fk_seat_layout_auditorium FOREIGN KEY (auditorium_id) REFERENCES auditoriums(id) ON DELETE CASCADE,
   CONSTRAINT fk_seat_layout_user FOREIGN KEY (updated_by_user_id) REFERENCES users(id) ON DELETE SET NULL
  )`);
  await pool.execute(`CREATE TABLE IF NOT EXISTS showtime_seat_layouts (
   showtime_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
   layout_json LONGTEXT NOT NULL,
   created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
   CONSTRAINT fk_showtime_seat_layout_showtime FOREIGN KEY (showtime_id) REFERENCES showtimes(id) ON DELETE CASCADE
  )`);
  await pool.execute(`CREATE TABLE IF NOT EXISTS seat_layout_presets (
   id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
   name VARCHAR(80) NOT NULL,
   layout_json LONGTEXT NOT NULL,
   created_by_user_id BIGINT UNSIGNED NULL,
   updated_by_user_id BIGINT UNSIGNED NULL,
   created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
   updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
   UNIQUE KEY uq_seat_layout_preset_name (name),
   CONSTRAINT fk_seat_layout_preset_created_by FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
   CONSTRAINT fk_seat_layout_preset_updated_by FOREIGN KEY (updated_by_user_id) REFERENCES users(id) ON DELETE SET NULL
  )`);
  const [columns]=await pool.execute("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='showtime_seats'");
  const names=new Set(columns.map(column=>column.COLUMN_NAME));
  if(!names.has("layout_row"))await pool.execute("ALTER TABLE showtime_seats ADD COLUMN layout_row SMALLINT UNSIGNED NOT NULL DEFAULT 0 AFTER row_label");
  if(!names.has("layout_column"))await pool.execute("ALTER TABLE showtime_seats ADD COLUMN layout_column SMALLINT UNSIGNED NOT NULL DEFAULT 0 AFTER seat_number");
  if(!names.has("category_color"))await pool.execute("ALTER TABLE showtime_seats ADD COLUMN category_color CHAR(7) NOT NULL DEFAULT '#58616f' AFTER category");
  if(!names.has("layout_active"))await pool.execute("ALTER TABLE showtime_seats ADD COLUMN layout_active TINYINT(1) NOT NULL DEFAULT 1 AFTER category_color");
 })()}
 try{await ready}catch(error){ready=null;throw error}
}
export async function ensureImaxLayoutPreset() {
 await pool.execute(`INSERT IGNORE INTO seat_layout_presets (name,layout_json,created_by_user_id,updated_by_user_id)
  SELECT 'IMAX',source.layout_json,source.updated_by_user_id,source.updated_by_user_id
  FROM auditorium_seat_layouts source
  JOIN auditoriums a ON a.id=source.auditorium_id
  JOIN cinemas c ON c.id=a.cinema_id
  WHERE c.name='ICON Cineconic' AND c.city='Bangkok' AND a.name='Screen 1'
  ORDER BY a.id LIMIT 1`);
}
export function parseStoredSeatLayout(value){if(!value)return null;try{return typeof value==="string"?JSON.parse(value):value}catch{return null}}

