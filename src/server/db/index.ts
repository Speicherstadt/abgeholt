import { Database } from "bun:sqlite";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import * as schema from "./schema.ts";

export type Db = ReturnType<typeof openDb>;

const repoMigrations = join(import.meta.dirname, "../../../drizzle");

/** `migrationsFolder`: in der App als eine Datei der entpackte Ordner (src/server/eingebettet.ts) */
export function openDb(file: string, migrationsFolder = repoMigrations) {
  const sqlite = new Database(file, { create: true, strict: true });
  sqlite.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder });
  return db;
}
