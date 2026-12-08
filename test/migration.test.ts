/** Migrationen auf bestehenden Daten: alte Kennungen deutscher Rezepte werden zu -de, Konten ohne Startdatum. */
import { Database } from "bun:sqlite";
import { cp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { openDb } from "../src/server/db/index.ts";
import { testDir } from "./helpers.ts";

const migrationsDir = join(import.meta.dirname, "../drizzle");

/** Die Migrationen bis einschließlich `lastIndex` (Index im Journal), wie eine ältere Version sie mitbrachte */
async function migrationsUpTo(target: string, lastIndex: number) {
  await cp(migrationsDir, target, { recursive: true });
  const journal = JSON.parse(await readFile(join(target, "meta/_journal.json"), "utf8")) as {
    entries: { idx: number }[];
  };
  journal.entries = journal.entries.filter((e) => e.idx <= lastIndex);
  await writeFile(join(target, "meta/_journal.json"), JSON.stringify(journal));
}

describe("Migration 0002: Kennungen deutscher Rezepte", () => {
  it("schreibt beim Öffnen Konten, Abrufe und Rechnungen auf -de um, andere Rezepte nicht", async () => {
    const { dir, cleanup } = await testDir("migration-0002");
    try {
      const file = join(dir, "abgeholt.db");
      await migrationsUpTo(join(dir, "alt"), 1);
      openDb(file, join(dir, "alt"));
      const db = new Database(file, { strict: true });
      const accounts: [string, string][] = [
        ["a1", "tesla"],
        ["a2", "smartmobil"],
        ["a3", "github"],
      ];
      for (const [id, recipeId] of accounts) {
        db.run("INSERT INTO accounts (id, recipe_id, name) VALUES (?, ?, ?)", [id, recipeId, id]);
        db.run(
          "INSERT INTO runs (id, account_id, recipe_id, recipe_version, status, since) VALUES (?, ?, ?, '1.0.0', 'ok', '2026-01-01')",
          [`r-${id}`, id, recipeId],
        );
        db.run(
          "INSERT INTO invoices (id, recipe_id, account_id, invoice_id, date, kind, path, sha256, size) VALUES (?, ?, ?, 'X1', '2026-01-01', 'pdf', 'x.pdf', 'h', 1)",
          [`i-${id}`, recipeId, id],
        );
      }
      db.close();
      openDb(file);
      const reopened = new Database(file, { strict: true });
      for (const table of ["accounts", "runs", "invoices"]) {
        const recipeIds = reopened
          .query(`SELECT recipe_id FROM ${table} ORDER BY recipe_id`)
          .all()
          .map((z) => (z as { recipe_id: string }).recipe_id);
        expect(recipeIds).toEqual(["github", "smartmobil-de", "tesla-de"]);
      }
      reopened.close();
    } finally {
      await cleanup();
    }
  });
});

describe("Migration 0003: AliExpress, Temu und ddownload als deutsche Rezepte", () => {
  it("schreibt beim Öffnen Konten, Abrufe und Rechnungen auf -de um, andere Rezepte nicht", async () => {
    const { dir, cleanup } = await testDir("migration-0003");
    try {
      const file = join(dir, "abgeholt.db");
      await migrationsUpTo(join(dir, "alt"), 2);
      openDb(file, join(dir, "alt"));
      const db = new Database(file, { strict: true });
      const recipeIds = ["aliexpress", "temu", "ddownload", "claude", "tesla-de"];
      for (const [n, recipeId] of recipeIds.entries()) {
        const id = `a${n}`;
        db.run("INSERT INTO accounts (id, recipe_id, name) VALUES (?, ?, ?)", [id, recipeId, id]);
        db.run(
          "INSERT INTO runs (id, account_id, recipe_id, recipe_version, status, since) VALUES (?, ?, ?, '1.0.0', 'ok', '2026-01-01')",
          [`r-${id}`, id, recipeId],
        );
        db.run(
          "INSERT INTO invoices (id, recipe_id, account_id, invoice_id, date, kind, path, sha256, size) VALUES (?, ?, ?, 'X1', '2026-01-01', 'pdf', 'x.pdf', 'h', 1)",
          [`i-${id}`, recipeId, id],
        );
      }
      db.close();
      openDb(file);
      const reopened = new Database(file, { strict: true });
      for (const table of ["accounts", "runs", "invoices"]) {
        const migrated = reopened
          .query(`SELECT recipe_id FROM ${table} ORDER BY recipe_id`)
          .all()
          .map((z) => (z as { recipe_id: string }).recipe_id);
        expect(migrated).toEqual([
          "aliexpress-de",
          "claude",
          "ddownload-de",
          "temu-de",
          "tesla-de",
        ]);
      }
      reopened.close();
    } finally {
      await cleanup();
    }
  });
});

describe("Migration account_start_date: Startdatum am Konto", () => {
  it("bestehende Konten bekommen kein Startdatum und holen wie bisher", async () => {
    const { dir, cleanup } = await testDir("migration-start-date");
    try {
      const file = join(dir, "abgeholt.db");
      const journal = JSON.parse(
        await readFile(join(migrationsDir, "meta/_journal.json"), "utf8"),
      ) as { entries: { idx: number; tag: string }[] };
      // Über den Namen gesucht: die Nummer kann sich vor dem Merge noch ändern
      const own = journal.entries.find((e) => e.tag.endsWith("_account_start_date"));
      await migrationsUpTo(join(dir, "alt"), own!.idx - 1);
      openDb(file, join(dir, "alt"));
      const db = new Database(file, { strict: true });
      db.run("INSERT INTO accounts (id, recipe_id, name) VALUES ('a1', 'github', 'GitHub')");
      db.close();
      openDb(file);
      const reopened = new Database(file, { strict: true });
      expect(reopened.query("SELECT start_date FROM accounts").all()).toEqual([
        { start_date: null },
      ]);
      reopened.close();
    } finally {
      await cleanup();
    }
  });
});

describe("Migration 0005: Ziele mit Art (Webhook oder E-Mail)", () => {
  it("vorhandene Ziele werden Webhooks und behalten ihre Angaben", async () => {
    const { dir, cleanup } = await testDir("migration-0005");
    try {
      const file = join(dir, "abgeholt.db");
      await migrationsUpTo(join(dir, "alt"), 4);
      openDb(file, join(dir, "alt"));
      const db = new Database(file, { strict: true });
      db.run(
        "INSERT INTO webhooks (id, name, url, file_field) VALUES ('w1', 'Haben', 'https://haben.example/api/v1/belege', 'datei')",
      );
      db.close();
      openDb(file);
      const reopened = new Database(file, { strict: true });
      expect(
        reopened
          .query("SELECT kind, url, file_field, email_to, email_subject, email_from FROM webhooks")
          .all(),
      ).toEqual([
        {
          kind: "webhook",
          url: "https://haben.example/api/v1/belege",
          file_field: "datei",
          email_to: null,
          email_subject: null,
          email_from: null,
        },
      ]);
      reopened.close();
    } finally {
      await cleanup();
    }
  });
});

describe("Migration delivery_error_codes: Code, Werte und rohe Antwort an der Zustellung", () => {
  it("alte Zustellungen behalten ihren Text und bekommen leere Felder", async () => {
    const { dir, cleanup } = await testDir("migration-delivery-error-codes");
    try {
      const file = join(dir, "abgeholt.db");
      const journal = JSON.parse(
        await readFile(join(migrationsDir, "meta/_journal.json"), "utf8"),
      ) as { entries: { idx: number; tag: string }[] };
      // Über den Namen gesucht: die Nummer kann sich vor dem Merge noch ändern
      const own = journal.entries.find((e) => e.tag.endsWith("_delivery_error_codes"));
      expect(own, "Migration *_delivery_error_codes fehlt").toBeDefined();
      await migrationsUpTo(join(dir, "alt"), own!.idx - 1);
      openDb(file, join(dir, "alt"));
      const db = new Database(file, { strict: true });
      db.run("INSERT INTO accounts (id, recipe_id, name) VALUES ('a1', 'github', 'GitHub')");
      db.run(
        "INSERT INTO invoices (id, recipe_id, account_id, invoice_id, date, kind, path, sha256, size) VALUES ('i1', 'github', 'a1', 'X1', '2026-01-01', 'pdf', 'x.pdf', 'h', 1)",
      );
      db.run(
        "INSERT INTO webhooks (id, name, url, file_field) VALUES ('w1', 'Haben', 'https://haben.example/api/v1/belege', 'datei')",
      );
      db.run(
        "INSERT INTO deliveries (id, webhook_id, invoice_id, status, attempts, response_status, last_error) VALUES ('d1', 'w1', 'i1', 'failed', 1, 404, 'HTTP 404: Nicht gefunden')",
      );
      db.close();
      openDb(file);
      const reopened = new Database(file, { strict: true });
      expect(
        reopened
          .query(
            "SELECT status, response_status, last_error, last_error_code, last_error_params, last_error_detail FROM deliveries",
          )
          .all(),
      ).toEqual([
        {
          status: "failed",
          response_status: 404,
          last_error: "HTTP 404: Nicht gefunden",
          last_error_code: null,
          last_error_params: null,
          last_error_detail: null,
        },
      ]);
      reopened.close();
    } finally {
      await cleanup();
    }
  });
});

describe("Migration target_accounts: Konten je Ziel (#64)", () => {
  it("bestehende Ziele bekommen „alle Konten“ und wartende Zustellungen bleiben, damit nach dem Update alles wie vorher weitergeht", async () => {
    const { dir, cleanup } = await testDir("migration-target-accounts");
    try {
      const file = join(dir, "abgeholt.db");
      const journal = JSON.parse(
        await readFile(join(migrationsDir, "meta/_journal.json"), "utf8"),
      ) as { entries: { idx: number; tag: string }[] };
      // Über den Namen gesucht: die Nummer kann sich vor dem Merge noch ändern
      const own = journal.entries.find((e) => e.tag.endsWith("_target_accounts"));
      expect(own, "Migration *_target_accounts fehlt").toBeDefined();
      await migrationsUpTo(join(dir, "alt"), own!.idx - 1);
      openDb(file, join(dir, "alt"));
      const db = new Database(file, { strict: true });
      db.run("INSERT INTO accounts (id, recipe_id, name) VALUES ('a1', 'github', 'GitHub')");
      db.run(
        "INSERT INTO webhooks (id, name, url, enabled) VALUES ('w1', 'An', 'https://a.example', 1), ('w2', 'Aus', 'https://b.example', 0)",
      );
      db.run(
        "INSERT INTO invoices (id, recipe_id, account_id, invoice_id, date, kind, path, sha256, size) VALUES ('i1', 'github', 'a1', 'X1', '2026-01-01', 'pdf', 'x.pdf', 'h', 1)",
      );
      db.run(
        "INSERT INTO deliveries (id, webhook_id, invoice_id, status, attempts) VALUES ('d1', 'w1', 'i1', 'pending', 2)",
      );
      db.close();
      openDb(file);
      const reopened = new Database(file, { strict: true });
      expect(
        reopened.query("SELECT id, enabled, all_accounts FROM webhooks ORDER BY id").all(),
      ).toEqual([
        { id: "w1", enabled: 1, all_accounts: 1 },
        { id: "w2", enabled: 0, all_accounts: 1 },
      ]);
      expect(reopened.query("SELECT count(*) AS n FROM webhook_accounts").get()).toEqual({ n: 0 });
      expect(reopened.query("SELECT id, status, attempts FROM deliveries").all()).toEqual([
        { id: "d1", status: "pending", attempts: 2 },
      ]);
      reopened.close();
    } finally {
      await cleanup();
    }
  });
});
