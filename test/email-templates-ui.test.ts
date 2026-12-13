/**
 * #106: Der Dialog einer E-Mail-Vorlage fragt nur ihre Felder ab, zeigt vor dem Speichern Empfänger und Absender, weist
 * auf das fehlende Sendekonto hin und legt ein normales E-Mail-Ziel an. Echte Oberfläche, die der Test selbst baut,
 * echter Server, Chromium von Playwright. Adressen erfunden.
 */
import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.ts";
import { testDir, uiContext, uiPoll } from "./helpers.ts";
import { buildUi } from "./ui-build.ts";

describe("E-Mail-Vorlage in der Oberfläche", () => {
  let app: Awaited<ReturnType<typeof createApp>>;
  let server: ReturnType<typeof Bun.serve>;
  let browser: Browser;
  let cleanup: () => Promise<void>;

  beforeAll(async () => {
    const t = await testDir("email-templates-ui");
    cleanup = t.cleanup;
    const uiDir = `${t.dir}/dist`;
    await buildUi(uiDir);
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

  afterAll(async () => {
    await browser.close();
    server.stop(true);
    await app.close();
    await cleanup();
  });

  it("sevDesk anbinden", async () => {
    const context = await uiContext(browser, { locale: "de-DE" });
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${server.port}/#forwarding`);
    await page.getByRole("button", { name: "Ziel hinzufügen" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: /^sevDesk/ }).click();

    await dialog.getByRole("link", { name: "Versand einrichten" }).waitFor();
    await uiPoll(() => dialog.locator("input:not([type=checkbox])").count()).toBe(1);
    await dialog.getByText("autobox@sevdesk.email", { exact: true }).waitFor();
    await dialog
      .getByLabel("Bei sevDesk registrierte E-Mail-Adresse")
      .fill("buchhaltung@example.org");
    await dialog.getByText("buchhaltung@example.org", { exact: true }).waitFor();
    await dialog.getByRole("button", { name: "Anbinden" }).click();
    await uiPoll(() => page.getByRole("dialog").count()).toBe(0);

    const [target] = await app.service.listWebhooks();
    expect(target).toMatchObject({
      kind: "email",
      name: "sevDesk",
      template: "sevdesk",
      to: "autobox@sevdesk.email",
      from: "buchhaltung@example.org",
      subject: "Rechnung {{invoice_id}} von {{recipe_name}}",
    });
    await page.getByRole("main").getByText("autobox@sevdesk.email").first().waitFor();

    // Danach ein E-Mail-Ziel wie jedes andere: bearbeiten und speichern
    await page.getByRole("button", { name: "sevDesk bearbeiten" }).click();
    await uiPoll(() => dialog.getByLabel("Abweichender Absender (optional)").inputValue()).toBe(
      "buchhaltung@example.org",
    );
    await dialog.getByLabel("Betreff").fill("Beleg {{invoice_id}}");
    await dialog.getByRole("button", { name: "Speichern" }).click();
    await uiPoll(async () => (await app.service.listWebhooks())[0]).toMatchObject({
      subject: "Beleg {{invoice_id}}",
      template: "sevdesk",
    });
    await context.close();
  });
});
