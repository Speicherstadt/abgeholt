/** Migrationen auf bestehenden Daten: alte Kennungen deutscher Rezepte werden zu -de. */
import { Database } from "bun:sqlite";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { openDb } from "../src/server/db/index.ts";
import { testDir } from "./helpers.ts";

describe("Migration 0002: Kennungen deutscher Rezepte", () => {
  it("schreibt Konten, Abrufe und Rechnungen auf -de um und lässt andere Rezepte in Ruhe", async () => {
    const { dir, cleanup } = await testDir("migration-0002");
    try {
      const datei = join(dir, "abgeholt.db");
      openDb(datei);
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
      const sql = await readFile(
        join(import.meta.dirname, "../drizzle/0002_rezept_kennungen_de.sql"),
        "utf8",
      );
      for (const teil of sql.split("--> statement-breakpoint")) db.run(teil);
      for (const tabelle of ["accounts", "runs", "invoices"]) {
        const rezepte = db
          .query(`SELECT recipe_id FROM ${tabelle} ORDER BY recipe_id`)
          .all()
          .map((z) => (z as { recipe_id: string }).recipe_id);
        expect(rezepte).toEqual(["github", "smartmobil-de", "tesla-de"]);
      }
      db.close();
    } finally {
      await cleanup();
    }
  });
});
