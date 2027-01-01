/**
 * „Anmeldung nötig“ in der Kontenliste, wenn sich das Rezept selbst anmelden kann: Knopf, Hinweis und Menü. Echte
 * Oberfläche (im Test gebaut), echter Server, Chromium von Playwright, kein Portal.
 */
import { chromium } from "playwright";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.ts";
import { openDb } from "../src/server/db/index.ts";
import { runs } from "../src/server/db/schema.ts";
import { testDir, uiContext, uiPoll } from "./helpers.ts";
import { buildUi } from "./ui-build.ts";

type RunError = { step: string; message: string; invoiceId?: string };

/** Ohne Trennstelle, breiter als ein Handy */
const LONG = `https://portal.example/${"a".repeat(120)}`;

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
    const midway = await app.service.createAccount({ recipeId: "o2-de", name: "Mitten", secrets });
    const failed = await app.service.createAccount({ recipeId: "o2-de", name: "Defekt", secrets });
    const renewed = await app.service.createAccount({ recipeId: "o2-de", name: "Erneuert" });
    await app.service.importSession(renewed.id, { cookies: [], origins: [] });
    await app.service.createAccount({ recipeId: "o2-de", name: "Neuling", secrets });
    const db = openDb(`${t.dir}/abgeholt.db`);
    const addRun = (
      accountId: string,
      errors: RunError[],
      status: "login_required" | "failed" = "login_required",
    ) =>
      db
        .insert(runs)
        .values({
          id: crypto.randomUUID(),
          accountId,
          recipeId: "o2-de",
          recipeVersion: "1.0.0",
          status,
          since: "2026-01-01",
          startedAt: "2026-12-10T10:00:00.000Z",
          finishedAt: "2026-12-10T10:00:05.000Z",
          errors: JSON.stringify(errors),
        })
        .run();
    addRun(ready.id, []);
    addRun(wrong.id, [{ step: "Anmelden", message: "Nach dem Login nicht angemeldet" }]);
    addRun(midway.id, [
      { step: "Datei prüfen", message: `Kaputte Datei ${LONG}`, invoiceId: "R-1" },
      { step: "PDF herunterladen", message: "Sitzung abgelaufen", invoiceId: "R-3" },
    ]);
    addRun(renewed.id, [{ step: "Anmelden", message: "Nach dem Login nicht angemeldet" }]);
    addRun(
      failed.id,
      [{ step: "Datei prüfen", message: "Kaputte Datei", invoiceId: "R-7" }],
      "failed",
    );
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
      await row("Bereit").getByText("meldet sich mit deinen Zugangsdaten an").waitFor();

      await row("Neuling")
        .getByRole("button", { name: /^Abrufen/ })
        .waitFor();

      await row("Falsch")
        .getByRole("button", { name: /^Anmelden/ })
        .waitFor();
      await row("Falsch").getByText("Im Menü „Erneut abrufen“ wählen").waitFor();
      expect(await row("Bereit").getByText("Im Menü").count()).toBe(0);
      await row("Falsch").getByText("Nach dem Login nicht angemeldet").waitFor();
      expect(
        await row("Falsch")
          .getByRole("button", { name: /Erneut abrufen/ })
          .isVisible(),
      ).toBe(false);
      await row("Falsch").getByRole("button", { name: /Mehr/ }).click();
      await row("Falsch")
        .getByRole("button", { name: /Erneut abrufen/ })
        .waitFor();
      await page.keyboard.press("Escape");

      // Inzwischen gespeicherte Sitzung: der alte Login-Fehler ist überholt
      await row("Erneuert").getByText("Angemeldet; jetzt").waitFor();
      expect(await row("Erneuert").getByText("Nach dem Login nicht angemeldet").count()).toBe(0);
      await row("Defekt").getByText("R-7").waitFor();

      // Mitten im Abruf abgelaufen (#133): Die Zeile nennt den Grund der Anmeldung, nicht den Fehler davor
      await row("Mitten").getByText("Sitzung abgelaufen").waitFor();
      expect(await row("Mitten").getByText("Kaputte Datei").count()).toBe(0);
      await row("Mitten").getByRole("button", { name: /Mehr/ }).click();
      await row("Mitten")
        .getByRole("button", { name: /Protokoll/ })
        .click();
      const log = page.getByRole("dialog");
      await log.getByText("Kaputte Datei").waitFor();
      expect(await log.getByText("Sitzung abgelaufen").count()).toBe(1);
      expect(await log.getByText("R-1").count()).toBe(1);
      expect(await log.getByText("R-3").count()).toBe(1);
      await page.setViewportSize({ width: 375, height: 700 });
      const overflow = () =>
        log.evaluate((d) =>
          Math.max(...[d, ...d.querySelectorAll("*")].map((e) => e.scrollWidth - e.clientWidth)),
        );
      await uiPoll(overflow).toBeLessThanOrEqual(1);
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.keyboard.press("Escape");

      // Im Protokoll steht nur der Befund: Der Rat hängt am heutigen Stand des Kontos, nicht am alten Abruf
      await row("Bereit").getByRole("button", { name: /Mehr/ }).click();
      await row("Bereit")
        .getByRole("button", { name: /Protokoll/ })
        .click();
      await log.getByText("nicht angemeldet").waitFor();
      expect(await log.getByText("bitte neu anmelden").count()).toBe(0);
      await page.keyboard.press("Escape");

      // Der Eintrag im Menü startet einen Abruf, nicht das Login-Fenster; abgefangen, damit kein Portal gefragt wird
      const started: string[] = [];
      await page.route(/\/accounts\/[^/]+\/(runs|login)$/, (route) => {
        if (route.request().method() !== "POST") return route.continue();
        started.push(new URL(route.request().url()).pathname.split("/").slice(-2).join("/"));
        return route.fulfill({ status: 200, json: {} });
      });
      await row("Falsch").getByRole("button", { name: /Mehr/ }).click();
      await row("Falsch")
        .getByRole("button", { name: /Erneut abrufen/ })
        .click();
      await uiPoll(() => started).toEqual([`${wrong.id}/runs`]);
    } finally {
      await browser.close();
      server.stop(true);
      await app.close();
      await t.cleanup();
    }
  });
});
