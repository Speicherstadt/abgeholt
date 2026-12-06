/**
 * Prüfung #93 in der Oberfläche: Zieht das Postfach im Tab „Abrufen“ auf einen anderen IMAP-Server um, darf der Tab
 * „Weitergabe“ den alten Sendeserver danach nicht mehr als eingetragen zeigen (Auftrag Punkt 3). Echte Oberfläche, die
 * der Test selbst baut (damit er auch ohne `bun run build` läuft, etwa in der CI), echter Server, Chromium von
 * Playwright. Alle Server erfunden (.test).
 */
import { type Browser, chromium } from "playwright";
import { build } from "vite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.ts";
import { testDir } from "./helpers.ts";

describe("Einstellungen nach dem Umzug des Postfachs (Oberfläche)", () => {
  let uiDir: string;
  let removeUi: () => Promise<void>;
  let app: Awaited<ReturnType<typeof createApp>>;
  let server: ReturnType<typeof Bun.serve>;
  let browser: Browser;
  let cleanup: () => Promise<void>;

  beforeAll(async () => {
    const t = await testDir("smtp-umzug-ui-dist");
    removeUi = t.cleanup;
    uiDir = `${t.dir}/dist`;
    // Vitest setzt NODE_ENV=test, Vite baute damit wie für die Entwicklung; gebaut wird wie mit `bun run build`
    const nodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      await build({ logLevel: "error", build: { outDir: uiDir, emptyOutDir: true } });
    } finally {
      process.env.NODE_ENV = nodeEnv;
    }
  });

  afterAll(async () => {
    await removeUi();
  });

  beforeEach(async () => {
    const t = await testDir("smtp-umzug-ui");
    cleanup = t.cleanup;
    app = await createApp({
      dataDir: t.dir,
      recipesDir: "recipes",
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

  /** Postfach auf A mit Sendeserver von A, Einstellungen offen, dann im Tab „Abrufen“ auf B umgezogen */
  async function moveInSettings() {
    await app.service.saveMailSettings({
      host: "imap.beispiel-a.test",
      port: 993,
      user: "ich@beispiel.test",
      password: "Pw-postfach-7q2m",
    });
    await app.service.saveSmtpSettings({
      source: "mailbox",
      host: "smtp.beispiel-a.test",
      port: 587,
    });

    const context = await browser.newContext({ locale: "de-DE" });
    const page = await context.newPage();
    const base = `http://127.0.0.1:${server.port}`;
    // Vorher steht der Server von A im Tab „Weitergabe“ (geladen beim Öffnen der Einstellungen)
    await page.goto(`${base}/#settings/forwarding`);
    await expect
      .poll(() => page.getByLabel("SMTP-Server").inputValue())
      .toBe("smtp.beispiel-a.test");

    // Umzug im Tab „Abrufen“
    await page.evaluate(() => {
      location.hash = "#settings/fetching";
    });
    const imap = page.getByLabel("IMAP-Server");
    await expect.poll(() => imap.inputValue()).toBe("imap.beispiel-a.test");
    await imap.fill("imap.beispiel-b.test");
    const mailboxForm = page.locator("form").filter({ has: imap });
    await mailboxForm.getByRole("button", { name: "Speichern" }).click();
    await mailboxForm.getByRole("status").getByText("Gespeichert.").waitFor();
    expect((await app.service.getMailSettings())?.host).toBe("imap.beispiel-b.test");
    // Der Server meldet den alten Sendeserver nicht mehr als gültig
    expect(await app.service.getSmtpSettings()).toMatchObject({ host: "", port: 0 });

    await page.evaluate(() => {
      location.hash = "#settings/forwarding";
    });
    const smtpField = page.getByLabel("SMTP-Server");
    await smtpField.waitFor();
    return { page, smtpField };
  }

  it("zeigt den Sendeserver des alten IMAP-Servers nach dem Umzug im selben Besuch nicht mehr an", async () => {
    const { smtpField } = await moveInSettings();
    await expect.poll(() => smtpField.inputValue(), { timeout: 3000 }).toBe("");
  });

  it("macht den alten Sendeserver nicht wieder gültig, wenn man unter „Weitergabe“ nur auf Speichern drückt", async () => {
    const { page, smtpField } = await moveInSettings();
    const smtpForm = page.locator("form").filter({ has: smtpField });
    // Mit leerem Pflichtfeld schickt der Browser gar nichts ab; dann kommt keine Antwort
    const saved = page
      .waitForResponse(
        (r) => r.url().endsWith("/settings/smtp") && r.request().method() === "PUT",
        { timeout: 3000 },
      )
      .catch(() => null);
    await smtpForm.getByRole("button", { name: "Speichern" }).click();
    await saved;
    expect((await app.service.getSmtpSettings())?.host).not.toBe("smtp.beispiel-a.test");
  });
  it("Gegenprobe: nach dem Neuladen der Seite ist das Feld leer (der Server liefert den richtigen Stand)", async () => {
    const { page } = await moveInSettings();
    await page.reload();
    const smtpField = page.getByLabel("SMTP-Server");
    await smtpField.waitFor();
    await expect.poll(() => smtpField.inputValue()).toBe("");
  });
});
