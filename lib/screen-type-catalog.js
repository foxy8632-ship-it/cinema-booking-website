import { randomUUID } from "node:crypto";
import { pool } from "@/lib/db";
import { SCREEN_PRESETS } from "@/lib/screen-presets";

let catalogReady;

export async function ensureScreenTypeCatalog() {
  if (!catalogReady) {
    catalogReady = (async () => {
      await pool.execute(`CREATE TABLE IF NOT EXISTS screen_types (
        id VARCHAR(40) NOT NULL PRIMARY KEY,
        name VARCHAR(80) NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_screen_type_name (name)
      )`);
      const [[count]] = await pool.execute("SELECT COUNT(*) AS total FROM screen_types");
      if (Number(count.total) === 0) {
        const values = SCREEN_PRESETS.flatMap(({ id, label }) => [id, label]);
        await pool.execute(
          `INSERT IGNORE INTO screen_types (id, name) VALUES ${SCREEN_PRESETS.map(() => "(?, ?)").join(", ")}`,
          values,
        );
      }
    })();
  }

  try {
    await catalogReady;
  } catch (error) {
    catalogReady = null;
    throw error;
  }
}

export function screenTypeSlug(name) {
  const slug = String(name || "").trim().toLocaleLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
    .slice(0, 40).replace(/-+$/g, "");
  return slug || `screen-${randomUUID().slice(0, 8)}`;
}

