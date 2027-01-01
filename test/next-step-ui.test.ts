/**
 * „Anmeldung nötig“ in der Kontenliste, wenn sich das Rezept selbst anmelden kann: Knopf, Hinweis und Menü. Echte
 * Oberfläche (im Test gebaut), echter Server, Chromium von Playwright, kein Portal.
 */
import { chromium } from "playwright";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.ts";
import { openDb } from "../src/server/db/index.ts";
import { runs } from "../src/server/db/schema.ts";
import { testDir, uiContext } from "./helpers.ts";
import { buildUi } from "./ui-build.ts";

const secrets = { "login.username": "ich@example.com", "login.password": "geheim" };

describe("Nächster Schritt nach „Anmeldung nötig“ (Oberfläche)", () => {
  it("führt mit Zugangsdaten zum Abruf; nach gescheitertem Login steht „Erneut abrufen“ im Menü", async () => {
    const t = await testDir("next-step-ui");
    const uiDir = `${t.dir}/dist`;
    await buildUi(uiDir);
    const app = await createApp({
      dataDir: t.dir,
      recipesDir: "recipes",
      uiDir,
      deliveryIntervalMs: 0,
    });
    const ready = await app.service.createAccount({ recipeId: "o2-de", name: "Bereit", secrets });
    const wrong = await app.service.createAccount({ recipeId: "o2-de", name: "Falsch", secrets });
    const db = openDb(`${t.dir}/abgeholt.db`);
    const loginRequired = (accountId: string, errors: { step: string; message: string }[]) =>
      db
        .insert(runs)
        .values({
          id: crypto.randomUUID(),
          accountId,
          recipeId: "o2-de",
          recipeVersion: "1.0.0",
          status: "login_required",
          since: "2026-01-01",
          startedAt: "2026-12-10T10:00:00.000Z",
          finishedAt: "2026-12-10T10:00:05.000Z",
          errors: JSON.stringify(errors),
        })
        .run();
    loginRequired(ready.id, []);
    loginRequired(wrong.id, [{ step: "Anmelden", message: "Nach dem Login nicht angemeldet" }]);
    db.$client.close();
    const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: app.app.fetch });
    const browser = await chromium.launch();
    try {
      const page = await (await uiContext(browser, { locale: "de-DE" })).newPage();
      await page.goto(`http://127.0.0.1:${server.port}/#accounts`);
      const row = (name: string) => page.getByRole("listitem").filter({ hasText: name });

      await row("Bereit")
        .getByRole("button", { name: /Erneut abrufen/ })
        .waitFor();
      await row("Bereit").getByText("meldet sich mit den hinterlegten Zugangsdaten an").waitFor();

      await row("Falsch")
        .getByRole("button", { name: /^Anmelden/ })
        .waitFor();
      await row("Falsch").getByText("Nach dem Login nicht angemeldet").waitFor();
      expect(await row("Falsch").getByText("Erneut abrufen").isVisible()).toBe(false);
      await row("Falsch").getByRole("button", { name: /Mehr/ }).click();
      await row("Falsch")
        .getByRole("button", { name: /Erneut abrufen/ })
        .waitFor();
    } finally {
      await browser.close();
      server.stop(true);
      await app.close();
      await t.cleanup();
    }
  });
});
