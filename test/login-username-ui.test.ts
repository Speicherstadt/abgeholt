/**
 * „Konto bearbeiten“ mit gespeicherten Zugangsdaten: Der Benutzername steht im Feld, Passwort und TOTP-Geheimnis
 * zeigen „•••••• gespeichert“, damit die Zugangsdaten nicht verschwunden wirken. Echte Oberfläche, die der Test selbst
 * baut, echter Server, Chromium von Playwright. Alle Werte erfunden.
 */
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.ts";
import { testDir } from "./helpers.ts";
import { buildUi } from "./ui-build.ts";

const USERNAME = "ich@beispiel.test";

describe("Konto bearbeiten: gespeicherte Zugangsdaten (Oberfläche)", () => {
  let uiDir: string;
  let removeUi: () => Promise<void>;
  let app: Awaited<ReturnType<typeof createApp>>;
  let server: ReturnType<typeof Bun.serve>;
  let browser: Browser;
  let cleanup: () => Promise<void>;
  let accountId: string;

  beforeAll(async () => {
    const t = await testDir("login-username-ui-dist");
    removeUi = t.cleanup;
    uiDir = `${t.dir}/dist`;
    await buildUi(uiDir);
  });

  afterAll(async () => {
    await removeUi();
  });

  beforeEach(async () => {
    const t = await testDir("login-username-ui");
    cleanup = t.cleanup;
    app = await createApp({ dataDir: t.dir, recipesDir: "recipes", uiDir, deliveryIntervalMs: 0 });
    server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: app.app.fetch });
    browser = await chromium.launch();
    accountId = (
      await app.service.createAccount({
        recipeId: "github",
        name: "GitHub",
        secrets: { "login.username": USERNAME, "login.password": "Pw-login-9x4k" },
      })
    ).id;
  });

  afterEach(async () => {
    await browser.close();
    server.stop(true);
    await app.close();
    await cleanup();
  });

  async function openEdit(): Promise<Page> {
    const page = await (await browser.newContext({ locale: "de-DE" })).newPage();
    await page.goto(`http://127.0.0.1:${server.port}/#accounts`);
    await page.getByRole("button", { name: "Mehr" }).click();
    await page.getByRole("button", { name: "Bearbeiten" }).click();
    await page.getByRole("dialog", { name: "Konto bearbeiten" }).waitFor();
    return page;
  }

  async function save(page: Page) {
    const saved = page.waitForResponse(
      (r) => r.url().endsWith(`/accounts/${accountId}`) && r.request().method() === "PATCH",
    );
    await page.getByRole("button", { name: "Speichern" }).click();
    return (await saved).request().postDataJSON() as { secrets: Record<string, string> };
  }

  it("zeigt den Benutzernamen im Feld und Passwort und TOTP als gespeichert oder leer", async () => {
    const page = await openEdit();
    expect(await page.getByLabel("Benutzername oder E-Mail").inputValue()).toBe(USERNAME);
    await page.getByText("Gespeichert. Leeren löscht ihn.").waitFor();
    const password = page.getByLabel("Passwort", { exact: true });
    expect(await password.inputValue()).toBe("");
    expect(await password.getAttribute("placeholder")).toBe("•••••• gespeichert");
    // Ohne gespeichertes TOTP-Geheimnis kein Platzhalter, sondern der Hinweis zur Einrichtung
    expect(await page.getByLabel("TOTP-Geheimnis").getAttribute("placeholder")).toBeNull();
  });

  it("behält alles, wenn man nur speichert", async () => {
    const page = await openEdit();
    const body = await save(page);
    // Unverändert geht der Benutzername nicht mit; leere Geheimnisse heißen „behalten“
    expect(body.secrets).toEqual({ "login.password": "", "login.totp": "" });
    const account = await app.service.getAccount(accountId);
    expect(account.loginUsername).toBe(USERNAME);
    expect(account.secretNames).toContain("login.password");
  });

  it("löscht den Benutzernamen, wenn man das Feld leert", async () => {
    const page = await openEdit();
    await page.getByLabel("Benutzername oder E-Mail").fill("");
    const body = await save(page);
    expect(body.secrets["login.username"]).toBe("-");
    const account = await app.service.getAccount(accountId);
    expect(account.loginUsername).toBeNull();
    expect(account.secretNames).toEqual(["login.password"]);
  });

  it("überschreibt einen inzwischen geänderten Benutzernamen nicht, wenn man nur den Namen ändert", async () => {
    const page = await openEdit();
    // Ein anderer Tab hat den Benutzernamen geändert, während dieser Dialog offen ist
    await app.service.updateAccount(accountId, {
      secrets: { "login.username": "neu@beispiel.test" },
    });
    await page.getByLabel("Name", { exact: true }).fill("GitHub privat");
    const body = await save(page);
    expect(body.secrets).not.toHaveProperty("login.username");
    expect((await app.service.getAccount(accountId)).loginUsername).toBe("neu@beispiel.test");
  });

  it("behandelt nur Leerzeichen wie ein geleertes Feld", async () => {
    const page = await openEdit();
    await page.getByLabel("Benutzername oder E-Mail").fill("   ");
    const body = await save(page);
    expect(body.secrets["login.username"]).toBe("-");
  });

  it("zeigt ein gespeichertes TOTP-Geheimnis als gespeichert, mit dem Hinweis zum Löschen", async () => {
    await app.service.updateAccount(accountId, { secrets: { "login.totp": "JBSWY3DPEHPK3PXP" } });
    const page = await openEdit();
    const totp = page.getByLabel("TOTP-Geheimnis");
    expect(await totp.inputValue()).toBe("");
    expect(await totp.getAttribute("placeholder")).toBe("•••••• gespeichert");
    await page
      .getByText("Gespeichert. Leer lassen, um es zu behalten; „-“ löscht es.")
      .nth(1)
      .waitFor();
  });

  it("zeigt ein gespeichertes Geheimnis des Rezepts als gespeichert", async () => {
    app.service.deleteAccount(accountId);
    await app.service.createAccount({
      recipeId: "cloudflare",
      name: "Cloudflare",
      secrets: { token: "Tk-beispiel-3v8p" },
    });
    const page = await (await browser.newContext({ locale: "de-DE" })).newPage();
    await page.goto(`http://127.0.0.1:${server.port}/#accounts`);
    await page.getByRole("button", { name: "Mehr" }).click();
    await page.getByRole("button", { name: "Bearbeiten" }).click();
    const token = page.getByLabel(/API token/);
    expect(await token.inputValue()).toBe("");
    expect(await token.getAttribute("placeholder")).toBe("•••••• gespeichert");
  });

  it("schickt einen gespeicherten Benutzernamen mit Leerzeichen am Rand unverändert nicht mit", async () => {
    await app.service.updateAccount(accountId, { secrets: { "login.username": " ich " } });
    const page = await openEdit();
    const body = await save(page);
    expect(body.secrets).not.toHaveProperty("login.username");
    expect((await app.service.getAccount(accountId)).loginUsername).toBe(" ich ");
  });
});
