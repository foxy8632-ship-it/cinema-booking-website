import bcrypt from "bcryptjs";
import mysql from "mysql2/promise";

const tidbCa = process.env.DB_SSL_CA_BASE64
  ? Buffer.from(process.env.DB_SSL_CA_BASE64, "base64")
  : undefined;

const db = await mysql.createConnection({
  host: process.env.DB_HOST || "127.0.0.1",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "cinema_booking",
  ssl: process.env.DB_SSL === "true"
    ? {
        minVersion: "TLSv1.2",
        rejectUnauthorized: true,
        ...(tidbCa ? { ca: tidbCa } : {}),
      }
    : undefined,
});

try {
  const adminName = process.env.ADMIN_NAME || "Cinema Admin";
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminEmail || !adminPassword || adminPassword.length < 12) throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD (at least 12 characters) in .env.local first.");
  const hash = await bcrypt.hash(adminPassword, 12);
  await db.execute(`INSERT INTO users (fullname, email, password_hash, role, status) VALUES (?, ?, ?, 'admin', 'active')
    ON DUPLICATE KEY UPDATE fullname = VALUES(fullname), password_hash = VALUES(password_hash), role = 'admin', status = 'active', assigned_cinema_id = NULL`, [adminName, adminEmail, hash]);

  await db.execute("INSERT INTO cinemas (name, city, address) VALUES ('ReelSeat Downtown', 'Yangon', 'Downtown demo location') ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)");
  const [[cinema]] = await db.execute("SELECT id FROM cinemas WHERE name = 'ReelSeat Downtown' AND city = 'Yangon'");
  await db.execute("INSERT INTO auditoriums (cinema_id, name) VALUES (?, 'Screen 1') ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)", [cinema.id]);
  const [[auditorium]] = await db.execute("SELECT id FROM auditoriums WHERE cinema_id = ? AND name = 'Screen 1'", [cinema.id]);

  const films = [
    ["Hindi Medium", "hindi-medium", "A comedy-drama title listed in the supplied cinema plan.", "Comedy / Drama", "Hindi", 132, "PG"],
    ["Resident Evil - Raccoon City", "resident-evil-raccoon-city", "A horror-action title listed in the supplied cinema plan.", "Action / Horror", "English", 107, "16+"],
    ["No Time to Die", "no-time-to-die", "An action title listed in the supplied cinema plan.", "Action / Thriller", "English", 163, "13+"],
    ["Shang-Chi", "shang-chi", "A superhero title listed in the supplied cinema plan.", "Action / Fantasy", "English", 132, "13+"],
    ["Avengers: Infinity War", "avengers-infinity-war", "A superhero title listed in the supplied cinema plan.", "Action / Sci-Fi", "English", 149, "13+"],
    ["Fast & Furious 7", "fast-and-furious-7", "An action title listed in the supplied cinema plan.", "Action", "English", 137, "13+"],
    ["Spider Man", "spider-man", "A superhero title listed in the supplied cinema plan.", "Action / Adventure", "English", 121, "PG"],
    ["Sultan", "sultan", "A sports-drama title listed in the supplied cinema plan.", "Drama / Sport", "Hindi", 170, "PG"],
  ];
  const filmIds = {};
  for (const f of films) {
    const releaseStatus = f[1] === "hindi-medium" ? "now_showing" : "upcoming";
    await db.execute(`INSERT INTO movies (title, slug, synopsis, genre, language, runtime_minutes, age_rating, release_status, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'published') ON DUPLICATE KEY UPDATE title = VALUES(title), release_status = VALUES(release_status), status = 'published'`, [...f, releaseStatus]);
    const [[row]] = await db.execute("SELECT id FROM movies WHERE slug = ?", [f[1]]);
    filmIds[f[1]] = row.id;
  }

  const [[existing]] = await db.execute("SELECT id FROM showtimes WHERE movie_id = ? AND cinema_id = ? AND auditorium_id = ? LIMIT 1", [filmIds["hindi-medium"], cinema.id, auditorium.id]);
  if (!existing) {
    const start = new Date(); start.setDate(start.getDate() + 1); start.setHours(18, 30, 0, 0);
    const asSql = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:00`;
    const [result] = await db.execute(`INSERT INTO showtimes (movie_id, cinema_id, auditorium_id, start_at, end_at)
      VALUES (?, ?, ?, ?, DATE_ADD(?, INTERVAL 152 MINUTE))`, [filmIds["hindi-medium"], cinema.id, auditorium.id, asSql(start), asSql(start)]);
    for (const row of ["A", "B", "C", "D", "E"]) {
      const category = ["A", "B"].includes(row) ? "Opera Chair" : row === "E" ? "Honey Moon" : "Normal";
      const price = category === "Opera Chair" ? 250 : category === "Honey Moon" ? 300 : 150;
      for (let seat = 1; seat <= 10; seat++) await db.execute("INSERT INTO showtime_seats (showtime_id, row_label, seat_number, category, price) VALUES (?, ?, ?, ?, ?)", [result.insertId, row, seat, category, price]);
    }
  }
  console.log(`Demo data ready. Admin email: ${adminEmail}`);
  console.log("Example film titles are from the supplied cinema plan. Replace demo schedule and catalog before real use.");
} finally {
  await db.end();
}
