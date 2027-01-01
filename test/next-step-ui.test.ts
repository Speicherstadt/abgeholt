/**
 * Kontenliste nach „Anmeldung nötig“ bei einem Rezept mit automatischem Login: Knopf, Menü und Hinweistext passen
 * zueinander. Echte Oberfläche (im Test gebaut), echter Server, Chromium von Playwright; kein Abruf, kein Portal.
 */
import { Database } from "bun:sqlite";
import { join } from "node:path";
import { type Browser, chromium } from "playwright";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.ts";
import { testDir, uiContext, uiPoll } from "./helpers.ts";
import { buildUi } from "./ui-build.ts";

describe("Kontenliste: „Anmeldung nötig“ mit automatischem Login", () => {
  let uiDir: string;
  let removeUi: () => Promise<void>;
  let dataDir: string;
  let app: Awaited<ReturnType<typeof createApp>>;
  let server: ReturnType<typeof Bun.serve>;
  let browser: Browser;
  let cleanup: () => Promise<void>;

  beforeAll(async () => {
    const t = await testDir("next-step-ui-dist");
    removeUi = t.cleanup;
    uiDir = `${t.dir}/dist`;
    await buildUi(uiDir);
  });

  afterAll(async () => {
    await removeUi();
  });

  beforeEach(async () => {
    const t = await testDir("next-step-ui");
    cleanup = t.cleanup;
    dataDir = t.dir;
    app = await createApp({ dataDir, recipesDir: "recipes", uiDir, deliveryIntervalMs: 0 });
    server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: app.app.fetch });
    browser = await chromium.launch();
  });

  afterEach(async () => {
    await browser.close();
    server.stop(true);
    await app.close();
    await cleanup();
  });

  /** Öffnet die Kontenliste mit einem o2-Konto samt Zugangsdaten, dessen letzter Abruf `login_required` ist */
  async function openWith(errors: { step: string; message: string }[]) {
    const { id } = await app.service.createAccount({
      recipeId: "o2-de",
      name: "Mobilfunk",
      secrets: { "login.username": "test@example.invalid", "login.password": "nur-im-test" },
    });
    const db = new Database(join(dataDir, "abgeholt.db"));
    try {
      db.run(
        "INSERT INTO runs (id, account_id, recipe_id, recipe_version, status, since, errors) VALUES ('r1', ?, 'o2-de', '1.0.0', 'login_required', '2026-01-01', ?)",
        [id, JSON.stringify(errors)],
      );
    } finally {
      db.close();
    }
    const context = await uiContext(browser, { locale: "de-DE" });
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${server.port}/#accounts`);
    const row = page.getByRole("listitem").filter({ hasText: "Mobilfunk" });
    const openMenu = () => row.getByRole("button", { name: "Mehr zu Mobilfunk" }).click();
    return { page, row, openMenu };
  }

  it("ohne Loginversuch: „Erneut abrufen“ ist der Knopf, der Text kündigt den Login an, „Neu anmelden“ steht im Menü", async () => {
    const { page, row, openMenu } = await openWith([]);
    await uiPoll(() => row.textContent()).toContain("mit den hinterlegten Zugangsdaten");
    expect(await row.getByRole("button", { name: /Erneut abrufen/ }).count()).toBe(1);
    await openMenu();
    await uiPoll(() => page.getByRole("button", { name: "Mobilfunk neu anmelden" }).count()).toBe(
      1,
    );
    expect(await page.getByRole("button", { name: /^Erneut abrufen/ }).count()).toBe(1);
  });

  it("nach gescheitertem Login: „Anmelden“ ist der Knopf, der Fehler steht da, „Erneut abrufen“ im Menü", async () => {
    const { page, row, openMenu } = await openWith([
      { step: "Anmelden", message: "Passwort abgelehnt" },
    ]);
    await uiPoll(() => row.textContent()).toContain("Passwort abgelehnt");
    expect(await row.getByRole("button", { name: /^Anmelden/ }).count()).toBe(1);
    await openMenu();
    await uiPoll(() => page.getByRole("button", { name: /^Erneut abrufen/ }).count()).toBe(1);
  });
});
