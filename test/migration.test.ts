/** Migrationen auf bestehenden Daten: alte Kennungen deutscher Rezepte werden zu -de. */
import { Database } from "bun:sqlite";
import { cp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { openDb } from "../src/server/db/index.ts";
import { testDir } from "./helpers.ts";

const migrationen = join(import.meta.dirname, "../drizzle");

/** Die Migrationen bis einschließlich `bis` (Index im Journal), wie eine ältere Version sie mitbrachte */
async function migrationenBis(ziel: string, bis: number) {
  await cp(migrationen, ziel, { recursive: true });
  const journal = JSON.parse(await readFile(join(ziel, "meta/_journal.json"), "utf8")) as {
    entries: { idx: number }[];
  };
  journal.entries = journal.entries.filter((e) => e.idx <= bis);
  await writeFile(join(ziel, "meta/_journal.json"), JSON.stringify(journal));
}

describe("Migration 0002: Kennungen deutscher Rezepte", () => {
  it("schreibt beim Öffnen Konten, Abrufe und Rechnungen auf -de um, andere Rezepte nicht", async () => {
    const { dir, cleanup } = await testDir("migration-0002");
    try {
      const datei = join(dir, "abgeholt.db");
      await migrationenBis(join(dir, "alt"), 1);
      openDb(datei, join(dir, "alt"));
      const db = new Database(datei, { strict: true });
      const konten: [string, string][] = [
        ["a1", "tesla"],
        ["a2", "smartmobil"],
        ["a3", "github"],
      ];
      for (const [id, rezept] of konten) {
        db.run("INSERT INTO accounts (id, recipe_id, name) VALUES (?, ?, ?)", [id, rezept, id]);
        db.run(
          "INSERT INTO runs (id, account_id, recipe_id, recipe_version, status, since) VALUES (?, ?, ?, '1.0.0', 'ok', '2026-01-01')",
          [`r-${id}`, id, rezept],
        );
        db.run(
          "INSERT INTO invoices (id, recipe_id, account_id, invoice_id, date, kind, path, sha256, size) VALUES (?, ?, ?, 'X1', '2026-01-01', 'pdf', 'x.pdf', 'h', 1)",
          [`i-${id}`, rezept, id],
        );
      }
      db.close();
      openDb(datei);
      const neu = new Database(datei, { strict: true });
      for (const tabelle of ["accounts", "runs", "invoices"]) {
        const rezepte = neu
          .query(`SELECT recipe_id FROM ${tabelle} ORDER BY recipe_id`)
          .all()
          .map((z) => (z as { recipe_id: string }).recipe_id);
        expect(rezepte).toEqual(["github", "smartmobil-de", "tesla-de"]);
      }
      neu.close();
    } finally {
      await cleanup();
    }
  });
});
