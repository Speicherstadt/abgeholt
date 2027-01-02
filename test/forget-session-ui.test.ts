/**
 * „Sitzung vergessen“ (#246) in der Kontenliste: wer die Aktion hat, was danach am Konto steht und was die Rückfrage
 * sagt, wenn der Server ablehnt. Echte Oberfläche (im Test gebaut), echter Server, Chromium von Playwright, ohne Portal.
 */
import { Database } from "bun:sqlite";
import { join } from "node:path";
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
  let dataDir: string;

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
    dataDir = t.dir;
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

  it("auch eine nicht lesbare Sitzung lässt sich vergessen, sonst bliebe ihr Hinweis bis zur nächsten Anmeldung stehen", async () => {
    const db = new Database(join(dataDir, "abgeholt.db"));
    db.run("UPDATE accounts SET session_ciphertext = 'kaputt' WHERE id = ?", [signedIn]);
    db.close();
    const page = await open();
    const hint = row(page, "Privat").getByText("Gespeicherte Sitzung ist nicht lesbar");
    await hint.waitFor();
    await page.getByRole("button", { name: "Mehr zu Privat" }).click();
    await page.getByRole("button", { name: "Sitzung vergessen: Privat" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Vergessen" }).click();
    await uiPoll(() => hint.count()).toBe(0);
  });

  it("ohne Sitzung ist der nächste Schritt „Anmelden“, mit Zugangsdaten „Abrufen“, sonst führt der Knopf in einen Abruf, der nur scheitern kann", async () => {
    const create = async (name: string, secrets?: Record<string, string>) =>
      (await app.service.createAccount({ recipeId: browserRecipe.id, name, secrets })).id;
    const manual = await create("Handy");
    const incomplete = await create("Halb", { "login.username": "beispiel" });
    const source = await create("Quelle");
    gate.resolve();
    for (const id of [signedIn, manual, incomplete, source]) {
      await app.service.startRun(id);
      await app.service.idle();
      expect((await app.service.forgetSession(id)).lastRun?.status).toBe("ok");
    }
    const db = new Database(join(dataDir, "abgeholt.db"));
    db.run("UPDATE accounts SET credential_mode = 'source' WHERE id = ?", [source]);
    db.close();
    const page = await open();
    for (const name of ["Anmelden: Handy", "Anmelden: Halb", "Abrufen: Quelle", "Abrufen: Privat"])
      await page.getByRole("button", { name, exact: true }).waitFor();
  });

  it("während eines Abrufs ohne Sitzung und Zugangsdaten bleibt der Knopf „Abrufen“, sonst wechselt er mitten im Lauf", async () => {
    const { id } = await app.service.createAccount({ recipeId: browserRecipe.id, name: "Handy" });
    await app.service.startRun(id);
    const page = await open();
    await page.getByRole("button", { name: "Abrufen: Handy", exact: true }).waitFor();
  });

  it("danach verschwindet der Fehler eines früheren Schritts, sonst stehen Fehler und Erfolg zugleich da", async () => {
    const page = await open();
    await page.route("**/accounts/*/runs", (route) => route.abort());
    await page.getByRole("button", { name: "Abrufen: Privat", exact: true }).click();
    await page.getByRole("alert").filter({ hasText: /./ }).waitFor();
    await page.getByRole("button", { name: "Mehr zu Privat" }).click();
    await page.getByRole("button", { name: "Sitzung vergessen: Privat" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Vergessen" }).click();
    await page.getByText("Privat: Sitzung vergessen.").waitFor();
    await uiPoll(() => page.getByRole("alert").filter({ hasText: /./ }).count()).toBe(0);
  });

  it("danach verschwindet auch der Fehler von „Alle abrufen“, sonst stehen Fehler und Erfolg zugleich da", async () => {
    const page = await open();
    await page.route("**/runs/all", (route) => route.abort());
    await page.getByRole("button", { name: "Alle abrufen" }).click();
    await page.getByRole("alert").filter({ hasText: /./ }).waitFor();
    await page.getByRole("button", { name: "Mehr zu Privat" }).click();
    await page.getByRole("button", { name: "Sitzung vergessen: Privat" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Vergessen" }).click();
    await page.getByText("Privat: Sitzung vergessen.").waitFor();
    await uiPoll(() => page.getByRole("alert").filter({ hasText: /./ }).count()).toBe(0);
  });

  it("scheitert nach einem Schritt auch „Alle abrufen“, steht dessen Fehler da, sonst liest man den alten", async () => {
    const page = await open();
    const fail = (message: string) => ({
      status: 409,
      json: { error: { code: "conflict", message } },
    });
    await page.route("**/accounts/*/runs", (route) => route.fulfill(fail("Fehler des Schritts")));
    await page.route("**/runs/all", (route) => route.fulfill(fail("Fehler von Alle abrufen")));
    await page.getByRole("button", { name: "Abrufen: Privat", exact: true }).click();
    await page.getByText("Fehler des Schritts").waitFor();
    await page.getByRole("button", { name: "Alle abrufen" }).click();
    await page.getByText("Fehler von Alle abrufen").waitFor({ timeout: 5000 });
  });

  it("antwortet „Alle abrufen“ erst nach einem gescheiterten Schritt, bleibt dessen Fehler stehen, sonst liest ihn niemand", async () => {
    const page = await open();
    const slow = Promise.withResolvers<void>();
    await page.route("**/runs/all", async (route) => {
      await slow.promise;
      await route.fulfill({ status: 202, json: { queued: 3 } });
    });
    await page.route("**/accounts/*/runs", (route) => route.abort());
    const error = page.getByRole("alert").filter({ hasText: /./ });
    await page.getByRole("button", { name: "Alle abrufen" }).click();
    await page.getByRole("button", { name: "Abrufen: Privat", exact: true }).click();
    await error.waitFor();
    slow.resolve();
    await page.getByRole("status").filter({ hasText: /./ }).waitFor();
    expect(await error.count()).toBe(1);
  });

  it("scheitern „Alle abrufen“ und ein Schritt gleichzeitig, stehen beide Fehler da, sonst verdeckt der ältere den neuen", async () => {
    const page = await open();
    const slow = Promise.withResolvers<void>();
    const fail = (message: string) => ({
      status: 409,
      json: { error: { code: "conflict", message } },
    });
    await page.route("**/runs/all", async (route) => {
      await slow.promise;
      await route.fulfill(fail("Fehler von Alle abrufen"));
    });
    await page.route("**/accounts/*/runs", (route) => route.fulfill(fail("Fehler des Schritts")));
    await page.getByRole("button", { name: "Alle abrufen" }).click();
    await page.getByRole("button", { name: "Abrufen: Privat", exact: true }).click();
    await page.getByText("Fehler des Schritts").waitFor();
    slow.resolve();
    await page.getByText("Fehler von Alle abrufen").waitFor({ timeout: 5000 });
    expect(await page.getByText("Fehler des Schritts").count()).toBe(1);
  });

  it("scheitert ein Schritt, steht die vorige Erfolgsmeldung nicht mehr daneben, sonst hält man ihn für gelungen", async () => {
    const page = await open();
    await page.route("**/runs/all", (route) => route.fulfill({ status: 202, json: { queued: 3 } }));
    await page.route("**/accounts/*/runs", (route) => route.abort());
    const success = page.getByRole("status").filter({ hasText: /./ });
    await page.getByRole("button", { name: "Alle abrufen" }).click();
    await success.waitFor();
    await page.getByRole("button", { name: "Abrufen: Privat", exact: true }).click();
    await page.getByRole("alert").filter({ hasText: /./ }).waitFor();
    expect(await success.count()).toBe(0);
  });

  it.each<[string, (page: Page) => Promise<void>]>([
    [
      "Ziele ändern",
      async (page) => {
        await page.getByRole("button", { name: "Ziele von Privat ändern" }).click();
        await page.getByRole("dialog", { name: "Ziele von Privat" }).waitFor();
      },
    ],
    [
      "Konto bearbeiten",
      async (page) => {
        await page.getByRole("button", { name: "Mehr zu Privat" }).click();
        await page.getByRole("button", { name: "Privat bearbeiten" }).click();
        await page.getByRole("dialog").waitFor();
      },
    ],
    [
      "Konto anlegen",
      async (page) => {
        await page.getByRole("button", { name: "Konto anlegen" }).click();
        await page.getByRole("dialog").waitFor();
      },
    ],
    [
      "Code senden",
      async (page) => {
        // Ein Abruf beginnt zu warten, ohne dass hier jemand klickt (Zeitplan)
        await page.route("**/api/v1/accounts", async (route) => {
          const response = await route.fetch();
          const body = (await response.json()) as { data: { name: string; lastRun: unknown }[] };
          const prompt = { id: "frage", kind: "code", label: "Code" };
          for (const a of body.data)
            if (a.name === "Privat")
              a.lastRun = { id: "lauf", status: "waiting", errors: [], startedAt: "", prompt };
          await route.fulfill({ response, json: body });
        });
        await page.route("**/runs/lauf/answer", (route) => route.fulfill({ json: {} }));
        const dialog = page.getByRole("dialog");
        await dialog.getByRole("textbox").fill("123456");
        await dialog.getByRole("button", { name: "Senden" }).click();
      },
    ],
  ])(
    "„%s“ räumt den Fehler von „Alle abrufen“ weg, sonst steht er nach dem Erfolg noch da",
    async (_, act) => {
      await app.service.createWebhook({ name: "Ziel", url: "https://ziel.example/upload" });
      const page = await open();
      await page.route("**/runs/all", (route) => route.abort());
      await page.getByRole("button", { name: "Alle abrufen" }).click();
      const error = page.getByText("Abgeholt ist nicht erreichbar");
      await error.waitFor();
      await act(page);
      await uiPoll(() => error.count()).toBe(0);
    },
  );

  it("nach einer Ablehnung bleibt der Fokus auf dem Knopf der Rückfrage, sonst fängt man mit der Tastatur von vorn an", async () => {
    await app.service.startRun(signedIn);
    const page = await open();
    await page.getByRole("button", { name: "Mehr zu Privat" }).click();
    await page.getByRole("button", { name: "Sitzung vergessen: Privat" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Vergessen" }).press("Enter");
    await dialog.getByRole("alert").filter({ hasText: /./ }).waitFor();
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe("Vergessen");
  });

  it("eine abgebrochene, noch laufende Rückfrage schließt die eines anderen Kontos nicht, sonst verschwindet sie unter der Hand", async () => {
    const other = await app.service.createAccount({ recipeId: browserRecipe.id, name: "Firma" });
    await app.service.importSession(other.id, session);
    const page = await open();
    const slow = Promise.withResolvers<void>();
    await page.route(`**/accounts/${signedIn}/session`, async (route) => {
      await slow.promise;
      await route.continue();
    });
    const ask = async (name: string) => {
      await page.getByRole("button", { name: `Mehr zu ${name}` }).click();
      await page.getByRole("button", { name: `Sitzung vergessen: ${name}` }).click();
    };
    const dialog = page.getByRole("dialog");
    await ask("Privat");
    await dialog.getByRole("button", { name: "Vergessen" }).click();
    await dialog.getByRole("button", { name: "Abbrechen" }).click();
    await ask("Firma");
    await dialog.getByText("„Firma“").waitFor();
    slow.resolve();
    await row(page, "Privat").getByText("nicht angemeldet").waitFor();
    expect(await dialog.count()).toBe(1);
  });

  it("danach fragt das Angebot „täglich abrufen“ nicht mehr, sonst richtet man Abrufe ein, die nur scheitern können", async () => {
    for (const a of await app.service.listAccounts()) app.service.deleteAccount(a.id);
    const { id } = await app.service.createAccount({ recipeId: browserRecipe.id, name: "Privat" });
    await app.service.importSession(id, session);
    gate.resolve();
    await app.service.startRun(id);
    await app.service.idle();
    const page = await open();
    const offer = page.getByText("Der erste Abruf hat geklappt");
    await offer.waitFor();
    await page.getByRole("button", { name: "Mehr zu Privat" }).click();
    await page.getByRole("button", { name: "Sitzung vergessen: Privat" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Vergessen" }).click();
    await page.getByRole("button", { name: "Anmelden: Privat", exact: true }).waitFor();
    await uiPoll(() => offer.count()).toBe(0);
  });

  it("nach der Rückfrage ist das Konto nicht angemeldet und behält seine Zugangsdaten; abgebrochen bleibt die Sitzung", async () => {
    const page = await open("de-DE", { width: 375, height: 812 });
    const ask = async () => {
      await page.getByRole("button", { name: "Mehr zu Privat" }).click();
      await page.getByRole("button", { name: "Sitzung vergessen: Privat" }).click();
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
      "Sitzung vergessen: Privat",
      "Sitzung vergessen",
      "Vergessen",
      "Für dieses Konto läuft gerade ein Abruf. Versuch es noch einmal, wenn er fertig ist.",
    ],
    [
      "en-GB",
      "More for Privat",
      "Forget session: Privat",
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
