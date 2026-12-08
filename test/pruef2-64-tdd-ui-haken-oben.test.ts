/**
 * Nachprüfung #64 (TDD, Gegenprobe): Der Haken oben je Ziel speichert über updateWebhook und gibt beim Bestätigen der
 * Rückfrage discardOpen mit (src/ui/pages/AccountTargets.tsx, toggleAll). Der vorhandene Browser-Test bricht die
 * Rückfrage nur ab; ohne discardOpen blieb er grün, obwohl „Verwerfen“ dann nichts verwirft. Absicherung: auf dem
 * geprüften Stand grün. Echte Oberfläche (im Test gebaut), echter Server, Chromium von Playwright, Ziele erfunden.
 */
import { Database } from "bun:sqlite";
import { join } from "node:path";
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.ts";
import { testDir } from "./helpers.ts";
import { buildUi } from "./ui-build.ts";

describe("Nachprüfung #64: Haken oben mit Rückfrage", () => {
  let uiDir: string;
  let removeUi: () => Promise<void>;
  let dataDir: string;
  let app: Awaited<ReturnType<typeof createApp>>;
  let server: ReturnType<typeof Bun.serve>;
  let browser: Browser;
  let cleanup: () => Promise<void>;

  beforeAll(async () => {
    const t = await testDir("pruef2-64-ui-dist");
    removeUi = t.cleanup;
    uiDir = `${t.dir}/dist`;
    await buildUi(uiDir);
  }, 120_000);

  afterAll(async () => {
    await removeUi();
  });

  beforeEach(async () => {
    const t = await testDir("pruef2-64-ui");
    cleanup = t.cleanup;
    dataDir = t.dir;
    app = await createApp({
      dataDir,
      recipesDir: "recipes",
      targetsDir: "targets",
      uiDir,
      deliveryIntervalMs: 0,
    });
    server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: app.app.fetch });
    browser = await chromium.launch();
  });

  afterEach(async () => {
    await browser.close();
    server.stop(true);
    await app.close();
    await cleanup();
  });

  async function open(hash: string): Promise<Page> {
    const context = await browser.newContext({
      locale: "de-DE",
      viewport: { width: 1400, height: 900 },
    });
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${server.port}/#${hash}`);
    return page;
  }

  const tri = (page: Page, name: string) =>
    page
      .getByRole("checkbox", { name, exact: true })
      .evaluate((el: HTMLInputElement) =>
        el.indeterminate ? "some" : el.checked ? "all" : "none",
      );

  function seedDeliveries(webhookId: string, accountId: string, statuses: string[]) {
    const db = new Database(join(dataDir, "abgeholt.db"), { strict: true });
    statuses.forEach((status, i) => {
      db.run(
        `INSERT INTO invoices (id, recipe_id, account_id, invoice_id, date, kind, path, sha256, size)
         VALUES ('inv-${i}', 'cloudflare', '${accountId}', 'R-${i}', '2026-11-0${i + 1}', 'pdf', 'x.pdf', 'h${i}', 1)`,
      );
      db.run(
        `INSERT INTO deliveries (id, webhook_id, invoice_id, status, attempts, next_attempt_at)
         VALUES ('d-${i}', '${webhookId}', 'inv-${i}', '${status}', 1, '2099-01-01T00:00:00.000Z')`,
      );
    });
    db.close();
  }

  function deliveryStatuses(webhookId: string) {
    const db = new Database(join(dataDir, "abgeholt.db"), { strict: true });
    const rows = db
      .query("SELECT status FROM deliveries WHERE webhook_id = ? ORDER BY status")
      .all(webhookId) as { status: string }[];
    db.close();
    return rows.map((r) => r.status);
  }

  it("Absicherung: Haken oben bei voll, Rückfrage mit „Verwerfen“ bestätigt, leert die Auswahl und verwirft die offenen Zustellungen, sonst bleibt die Rückfrage mit einem Fehler stehen und nichts ändert sich", async () => {
    const a = (await app.service.createAccount({ recipeId: "cloudflare", name: "Konto A" })).id;
    const hook = await app.service.createWebhook({
      name: "Ziel",
      url: "https://ziel.example/upload",
    });
    seedDeliveries(hook.id, a, ["pending", "failed", "sent"]);
    const page = await open("accounts");
    const head = "Alle Konten an „Ziel“";
    await expect.poll(() => tri(page, head)).toBe("all");
    await page.getByRole("checkbox", { name: head, exact: true }).click();
    const dialog = page.getByRole("dialog");
    await expect.poll(() => dialog.textContent()).toContain("2 Zustellungen");
    await dialog.getByRole("button", { name: "Verwerfen" }).click();
    await expect.poll(async () => (await app.service.getWebhook(hook.id)).accounts).toEqual([]);
    expect(deliveryStatuses(hook.id)).toEqual(["sent"]);
    await expect.poll(() => dialog.count()).toBe(0);
    await expect.poll(() => tri(page, head)).toBe("none");
  });
});
