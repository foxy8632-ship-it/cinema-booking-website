import mysql from "mysql2/promise";

const sslCa = process.env.DB_SSL_CA_BASE64
  ? Buffer.from(process.env.DB_SSL_CA_BASE64, "base64")
  : undefined;

export const pool = mysql.createPool({
  host: process.env.DB_HOST || "127.0.0.1",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "cinema_booking",
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  timezone: "+07:00",
  dateStrings: true,
  ...(process.env.DB_SSL === "true"
    ? {
        ssl: {
          minVersion: "TLSv1.2",
          rejectUnauthorized: true,
          ...(sslCa ? { ca: sslCa } : {}),
        },
      }
    : {}),
});

pool.on("connection", (connection) => {
  connection.query("SET time_zone = '+07:00'", (error) => {
    if (error) console.error("Could not set the database session timezone to Asia/Bangkok.");
  });
});
