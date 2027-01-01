/**
 * „Sitzung vergessen“ (#246) in der Kontenliste: wer die Aktion hat, was danach am Konto steht und was die Rückfrage
 * sagt, wenn der Server ablehnt. Echte Oberfläche (im Test gebaut), echter Server, Chromium von Playwright, ohne Portal.
 */
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { defineApiRecipe, defineBrowserRecipe } from "../src/recipe/contract.ts";
import { createApp } from "../src/server/app.ts";
import { testDir, uiContext, uiPoll } from "./helpers.ts";
import { buildUi } from "./ui-build.ts";

const session = { cookies: [], origins: [] };

/** Der Abruf wartet, bis der Test ihn freigibt */
let gate = Promise.withResolvers<void>();

const common = {
  version: "1.0.0",
  async listInvoices() {
    return [];
  },
  async download(): Promise<never> {
    throw new Error("nicht gebraucht");
  },
};
const browserRecipe = defineBrowserRecipe({
  ...common,
  id: "portal-de",
  name: "Portal",
  loginUrl: "https://abgeholt.invalid/login",
  async isLoggedIn() {
    await gate.promise;
    return true;
  },
  // Nur damit das Konto Zugangsdaten annimmt
  async login() {},
});
const apiRecipe = defineApiRecipe({ ...common, id: "schnittstelle-de", name: "Schnittstelle" });

describe("Sitzung vergessen in der Oberfläche", () => {
  let uiDir: string;
  let removeUi: () => Promise<void>;
  let app: Awaited<ReturnType<typeof createApp>>;
  let server: ReturnType<typeof Bun.serve>;
  let browser: Browser;
  let cleanup: () => Promise<void>;
  let signedIn: string;

  beforeAll(async () => {
    const t = await testDir("forget-session-ui-dist");
    removeUi = t.cleanup;
    uiDir = `${t.dir}/dist`;
    await buildUi(uiDir);
  });

  afterAll(async () => {
    await removeUi();
  });

  beforeEach(async () => {
    gate = Promise.withResolvers<void>();
    const t = await testDir("forget-session-ui");
    cleanup = t.cleanup;
    const recipes = new Map([
      [browserRecipe.id, { recipe: browserRecipe, readme: null }],
      [apiRecipe.id, { recipe: apiRecipe, readme: null }],
    ]);
    app = await createApp({
      dataDir: t.dir,
      recipesDir: "",
      recipes: { recipes, errors: [] },
      uiDir,
      deliveryIntervalMs: 0,
    });
    server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: app.app.fetch });
    browser = await chromium.launch();
    const account = await app.service.createAccount({
      recipeId: browserRecipe.id,
      name: "Privat",
      secrets: { "login.username": "beispiel", "login.password": "beispiel" },
    });
    signedIn = account.id;
    await app.service.importSession(signedIn, session);
    await app.service.createAccount({ recipeId: browserRecipe.id, name: "Unbenutzt" });
    await app.service.createAccount({ recipeId: apiRecipe.id, name: "Token" });
  });

  afterEach(async () => {
    gate.resolve();
    await app.service.idle();
    await browser.close();
    server.stop(true);
    await app.close();
    await cleanup();
  });

  async function open(locale = "de-DE", viewport = { width: 1280, height: 800 }): Promise<Page> {
    const page = await (await uiContext(browser, { locale, viewport })).newPage();
    await page.goto(`http://127.0.0.1:${server.port}/#accounts`);
    await page.getByRole("listitem").filter({ hasText: "Privat" }).waitFor();
    return page;
  }

  const row = (page: Page, name: string) => page.getByRole("listitem").filter({ hasText: name });

  it("nur ein Konto mit gespeicherter Sitzung hat die Aktion, sonst stünde sie dort, wo es nichts zu vergessen gibt", async () => {
    const page = await open();
    const entries = async (name: string) => {
      await page.getByRole("button", { name: `Mehr zu ${name}` }).click();
      const texts = await row(page, name).locator("[popover] button").allTextContents();
      await page.keyboard.press("Escape");
      return texts;
    };
    expect(await entries("Privat")).toContain("Sitzung vergessen");
    expect(await entries("Unbenutzt")).not.toContain("Sitzung vergessen");
    expect(await entries("Token")).not.toContain("Sitzung vergessen");
  });

  it("nach der Rückfrage ist das Konto nicht angemeldet und behält seine Zugangsdaten; abgebrochen bleibt die Sitzung", async () => {
    const page = await open("de-DE", { width: 375, height: 812 });
    const ask = async () => {
      await page.getByRole("button", { name: "Mehr zu Privat" }).click();
      await page.getByRole("button", { name: "Sitzung von Privat vergessen" }).click();
    };
    const dialog = page.getByRole("dialog", { name: "Sitzung vergessen" });
    await ask();
    await dialog.getByText("Im Portal wirst du nicht abgemeldet").waitFor();
    await dialog.getByRole("button", { name: "Abbrechen" }).click();
    await uiPoll(() => dialog.count()).toBe(0);
    expect((await app.service.getAccount(signedIn)).sessionSavedAt).not.toBeNull();

    await ask();
    await dialog.getByRole("button", { name: "Vergessen" }).click();
    await uiPoll(() => page.getByRole("status").textContent()).toBe("Privat: Sitzung vergessen.");
    await row(page, "Privat").getByText("nicht angemeldet").waitFor();
    // Der Menüeintrag ist weg, der Fokus steht wieder am Knopf des Menüs
    await uiPoll(() =>
      page.evaluate(() => document.activeElement?.getAttribute("aria-label")),
    ).toBe("Mehr zu Privat");
    expect(await app.service.getAccount(signedIn)).toMatchObject({
      sessionSavedAt: null,
      secretNames: ["login.username", "login.password"],
    });
  });

  it.each([
    [
      "de-DE",
      "Mehr zu Privat",
      "Sitzung von Privat vergessen",
      "Sitzung vergessen",
      "Vergessen",
      "Für dieses Konto läuft gerade ein Abruf. Versuch es noch einmal, wenn er fertig ist.",
    ],
    [
      "en-GB",
      "More for Privat",
      "Forget session of Privat",
      "Forget session",
      "Forget",
      "A fetch is running for this account. Try again when it has finished.",
    ],
  ])(
    "während eines Abrufs erklärt die Rückfrage auf %s, warum es nicht geht, und bleibt offen",
    async (locale, menu, entry, title, confirm, reason) => {
      await app.service.startRun(signedIn);
      const page = await open(locale);
      await page.getByRole("button", { name: menu }).click();
      await page.getByRole("button", { name: entry }).click();
      const dialog = page.getByRole("dialog", { name: title });
      await dialog.getByRole("button", { name: confirm, exact: true }).click();
      await uiPoll(() => dialog.getByRole("alert").allTextContents()).toEqual([reason]);
      expect((await app.service.getAccount(signedIn)).sessionSavedAt).not.toBeNull();
    },
  );
});
