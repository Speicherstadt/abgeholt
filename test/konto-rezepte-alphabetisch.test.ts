/**
 * Auswahl „Rezept“ im Dialog „Konto anlegen“: die Rezepte stehen alphabetisch nach Namen, unabhängig vom Land (wie auf
 * der Seite „Rezepte“). Ohne die Regel stünden zuerst alle deutschen Rezepte, dann alle globalen. Die vorausgewählte
 * Option bleibt die, die vorher gewählt war. Echte Oberfläche (im Test gebaut), echter Server, Chromium von Playwright.
 */
import { type Browser, chromium } from "playwright";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.ts";
import { testDir } from "./helpers.ts";
import { buildUi } from "./ui-build.ts";

describe("Konto anlegen: Rezepte alphabetisch (Oberfläche)", () => {
  let uiDir: string;
  let removeUi: () => Promise<void>;
  let app: Awaited<ReturnType<typeof createApp>>;
  let server: ReturnType<typeof Bun.serve>;
  let browser: Browser;
  let cleanup: () => Promise<void>;

  beforeAll(async () => {
    const t = await testDir("konto-rezepte-dist");
    removeUi = t.cleanup;
    uiDir = `${t.dir}/dist`;
    await buildUi(uiDir);
  }, 120_000);

  afterAll(async () => {
    await removeUi();
  });

  beforeEach(async () => {
    const t = await testDir("konto-rezepte");
    cleanup = t.cleanup;
    app = await createApp({
      dataDir: t.dir,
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

  it("Auswahl „Rezept“ ist nach Namen sortiert; ohne die Regel stünden zuerst alle deutschen Rezepte (AliExpress, Amazon.de …), dann die globalen (Airbnb …)", async () => {
    const context = await browser.newContext({
      locale: "de-DE",
      viewport: { width: 1000, height: 900 },
    });
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${server.port}/#accounts`);
    await page.getByRole("button", { name: "Konto anlegen" }).click();

    const select = page.getByLabel("Rezept");
    await select.waitFor();
    // Die Anzeige ist „Name (Art)“; der Name steht vor der Klammer
    const labels = await select.locator("option").allTextContents();
    const names = labels.map((label) => label.replace(/\s\([^()]*\)$/, ""));

    expect(names).toEqual([
      "Airbnb",
      "AliExpress",
      "Amazon.de",
      "Bambu Lab",
      "Bitwarden",
      "Booking.com",
      "CHECK24",
      "Claude",
      "Cloudflare",
      "ddownload",
      "eBay.de",
      "freenet",
      "GitHub",
      "Google",
      "handyvertrag.de",
      "o2",
      "Setapp",
      "Skool",
      "smartmobil.de",
      "Temu",
      "Tesla",
      "Xentra",
    ]);
    // Vorausgewählt bleibt das erste Rezept der bisherigen Reihenfolge (deutsch, nach Kennung)
    expect(await select.inputValue()).toBe("aliexpress-de");

    await context.close();
  });
});
