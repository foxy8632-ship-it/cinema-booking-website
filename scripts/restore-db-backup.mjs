import { readFile } from "node:fs/promises";
import mysql from "mysql2/promise";

const dumpPath = process.argv[2];
const targetDatabase = process.env.RESTORE_DB_NAME || "cinema_booking_restored";
const tidbCa = process.env.DB_SSL_CA_BASE64
  ? Buffer.from(process.env.DB_SSL_CA_BASE64, "base64")
  : undefined;

if (!dumpPath) {
  console.error('Usage: npm run db:restore -- "C:\\path\\to\\cinema_booking.sql"');
  process.exit(1);
}

if (!/^[A-Za-z0-9_]+$/.test(targetDatabase)) {
  throw new Error("RESTORE_DB_NAME can only contain letters, numbers, and underscores.");
}

function splitSqlStatements(sql) {
  const statements = [];
  let statement = "";
  let quote = null;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < sql.length; i += 1) {
    const char = sql[i];
    const next = sql[i + 1];

    if (inLineComment) {
      if (char === "\n") {
        inLineComment = false;
        statement += "\n";
      }
      continue;
    }

    if (inBlockComment) {
      if (char === "*" && next === "/") {
        inBlockComment = false;
        i += 1;
        statement += " ";
      }
      continue;
    }

    if (quote) {
      statement += char;
      if (char === "\\" && quote !== "`") {
        if (next !== undefined) {
          statement += next;
          i += 1;
        }
        continue;
      }
      if (char === quote) {
        if (next === quote) {
          statement += next;
          i += 1;
        } else {
          quote = null;
        }
      }
      continue;
    }

    if (char === "-" && next === "-" && (sql[i + 2] === undefined || /\s/.test(sql[i + 2]))) {
      inLineComment = true;
      i += 1;
      continue;
    }
    if (char === "#") {
      inLineComment = true;
      continue;
    }
    if (char === "/" && next === "*") {
      inBlockComment = true;
      i += 1;
      continue;
    }
    if (char === "'" || char === '"' || char === "`") {
      quote = char;
      statement += char;
      continue;
    }
    if (char === ";") {
      if (statement.trim()) statements.push(statement.trim());
      statement = "";
      continue;
    }
    statement += char;
  }

  if (statement.trim()) statements.push(statement.trim());
  return statements;
}

const connectionOptions = {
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
};

let bootstrap;
let restoreConnection;
let createdTarget = false;

try {
  const rawDump = (await readFile(dumpPath, "utf8")).replace(/^\uFEFF/, "");
  const dumpStatements = splitSqlStatements(rawDump);
  const inserts = dumpStatements.filter((statement) => /^INSERT\s+INTO\s+/i.test(statement));
  if (!inserts.length) {
    throw new Error("No INSERT statements were found in this SQL backup.");
  }

  const schemaUrl = new URL("../database/schema.sql", import.meta.url);
  const schemaStatements = splitSqlStatements(await readFile(schemaUrl, "utf8"))
    .filter((statement) => !/^CREATE\s+DATABASE\b/i.test(statement))
    .filter((statement) => !/^USE\s+/i.test(statement));
  const tableNames = schemaStatements
    .map((statement) => statement.match(/^CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+`?([\w]+)`?/i)?.[1])
    .filter(Boolean);

  bootstrap = await mysql.createConnection(connectionOptions);
  const [existing] = await bootstrap.query("SHOW DATABASES LIKE ?", [targetDatabase]);
  if (existing.length) {
    throw new Error(
      `Target database '${targetDatabase}' already exists. Set RESTORE_DB_NAME to a new name to keep it safe.`,
    );
  }

  await bootstrap.query(
    `CREATE DATABASE \`${targetDatabase}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  );
  createdTarget = true;

  restoreConnection = await mysql.createConnection({
    ...connectionOptions,
    database: targetDatabase,
  });

  for (const statement of schemaStatements) await restoreConnection.query(statement);
  await restoreConnection.query("SET FOREIGN_KEY_CHECKS = 0");

  let restoredRows = 0;
  for (const statement of inserts) {
    const [result] = await restoreConnection.query(statement);
    restoredRows += result.affectedRows || 0;
  }

  await restoreConnection.query("SET FOREIGN_KEY_CHECKS = 1");

  for (const table of tableNames) {
    const [[row]] = await restoreConnection.query(
      `SELECT COALESCE(MAX(id), 0) + 1 AS next_id FROM \`${table}\``,
    );
    await restoreConnection.query(`ALTER TABLE \`${table}\` AUTO_INCREMENT = ${Number(row.next_id)}`);
  }

  console.log(`Backup imported successfully into '${targetDatabase}'.`);
  console.log(`Restored ${restoredRows} rows across ${tableNames.length} tables.`);
  console.log(`Change DB_NAME to ${targetDatabase} to view the restored data.`);
} catch (error) {
  console.error("Database restore failed:", error.message);
  if (createdTarget && bootstrap) {
    await bootstrap.query(`DROP DATABASE IF EXISTS \`${targetDatabase}\``).catch(() => {});
    console.error(`The incomplete restore database '${targetDatabase}' was removed.`);
  }
  process.exitCode = 1;
} finally {
  await restoreConnection?.end().catch(() => {});
  await bootstrap?.end().catch(() => {});
}
