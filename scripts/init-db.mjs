import { readFile } from "node:fs/promises";
import mysql from "mysql2/promise";

const schemaPath = new URL("../database/schema.sql", import.meta.url);
const databaseName = process.env.DB_NAME || "cinema_booking";
const tidbCa = process.env.DB_SSL_CA_BASE64
  ? Buffer.from(process.env.DB_SSL_CA_BASE64, "base64")
  : undefined;

if (!/^[A-Za-z0-9_]+$/.test(databaseName)) {
  throw new Error("DB_NAME can only contain letters, numbers, and underscores.");
}

const db = await mysql.createConnection({
  host: process.env.DB_HOST || "127.0.0.1",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  ssl: process.env.DB_SSL === "true"
    ? {
        minVersion: "TLSv1.2",
        rejectUnauthorized: true,
        ...(tidbCa ? { ca: tidbCa } : {}),
      }
    : undefined,
});

try {
  await db.query(
    `CREATE DATABASE IF NOT EXISTS \`${databaseName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  );
  await db.query(`USE \`${databaseName}\``);
  console.log(`Database ready: ${databaseName}`);

  const schema = await readFile(schemaPath, "utf8");

  // Run one statement at a time through mysql2 instead of the cloud SQL editor.
  const statements = schema
    .split(";")
    .map((statement) => statement.trim())
    .filter(Boolean)
    .filter((statement) => !/^CREATE\s+DATABASE\b/i.test(statement))
    .filter((statement) => !/^USE\s+/i.test(statement));

  for (const statement of statements) {
    await db.query(statement);
    const table = statement.match(/^CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+`?([\w]+)`?/i)?.[1];
    console.log(`Ready: ${table || "schema statement"}`);
  }

  console.log(`Database schema is ready (${statements.length} statements).`);
} catch (error) {
  console.error("Database setup failed:", error.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
