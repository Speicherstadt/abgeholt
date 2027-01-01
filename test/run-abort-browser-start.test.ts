/**
 * Läuft die Gesamtfrist ab, während der Browser startet oder danach nicht mehr antwortet, endet der Abruf, und der
 * Browser ist zu. Mit echtem Chromium, ohne Portal.
 */
import type { Browser } from "playwright";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openPage } from "../src/recipe/browser.ts";
import { defineBrowserRecipe } from "../src/recipe/contract.ts";
import { findBrowser } from "../src/recipe/find-browser.ts";
import { chromium } from "../src/recipe/playwright.ts";
import { until } from "./helpers.ts";
import { runService } from "./run-helpers.ts";
import { UI_WAIT_MS } from "./ui-wait.ts";

/** An diesem Wert ist der Timer der Gesamtfrist zu erkennen */
const RUN_TIMEOUT_MS = 3_600_123;

const isLoggedIn = vi.fn(async () => true);

const recipe = defineBrowserRecipe({
  id: "beispiel",
  name: "Beispiel",
  version: "1.0.0",
  loginUrl: "https://portal.example/",
  isLoggedIn,
  async listInvoices() {
    return [];
  },
  async download() {
    throw new Error("nichts zu laden");
  },
});

let cleanup: (() => Promise<void>) | undefined;
afterEach(async () => {
  vi.restoreAllMocks();
  isLoggedIn.mockClear();
  await cleanup?.();
  cleanup = undefined;
});

/**
 * Startet einen Abruf, dessen Frist erst mit `expire` abläuft: So hängt der Test nicht davon ab, wie lange der Browser
 * zum Starten braucht. `launched` bekommt den echten Browser vor der App.
 */
async function startRun(launched: (browser: Browser, expire: () => void) => void) {
  const s = await runService(recipe, {
    notify() {},
    runTimeoutMs: RUN_TIMEOUT_MS,
    browser: { executablePath: findBrowser() ?? undefined },
  });
  cleanup = s.cleanup;
  const account = await s.service.createAccount({ recipeId: recipe.id, name: "Privat" });
  const timers = vi.spyOn(globalThis, "setTimeout");
  const expire = () => {
    const deadline = timers.mock.calls.find(([, ms]) => ms === RUN_TIMEOUT_MS);
    if (!deadline) throw new Error("Der Abruf hat keine Gesamtfrist gestellt");
    deadline[0]();
  };
  const browsers: Browser[] = [];
  const type = chromium();
  const launch = type.launch.bind(type);
  vi.spyOn(type, "launch").mockImplementation(async (options) => {
    const browser = await launch(options);
    browsers.push(browser);
    launched(browser, expire);
    return browser;
  });
  const run = await s.service.startRun(account.id);
  return { service: s.service, browsers, get: () => s.service.getRun(run.id) };
}

const timedOut = {
  status: "failed",
  errors: [{ step: "Start browser", messageCode: "run_timeout" }],
};

describe.skipIf(!findBrowser())("Gesamtfrist beim Start des Browsers", () => {
  it("läuft sie während des Starts ab, ist der Browser danach zu und das Rezept läuft nicht", async () => {
    const s = await startRun((_browser, expire) => expire());
    await s.service.idle();
    expect(s.get()).toMatchObject(timedOut);
    expect(isLoggedIn).not.toHaveBeenCalled();
    expect(s.browsers.map((b) => b.isConnected())).toEqual([false]);
  });

  it("antwortet der Browser nach dem Start nicht mehr, endet der Abruf trotzdem und der Browser ist zu", async () => {
    const hanging = Promise.withResolvers<never>();
    hanging.promise.catch(() => {});
    const s = await startRun((browser, expire) => {
      vi.spyOn(browser, "newContext").mockImplementation(() => {
        expire();
        return hanging.promise;
      });
    });
    try {
      expect(await until(s.get, (r) => r.status !== "running", UI_WAIT_MS)).toMatchObject(timedOut);
      await s.service.idle();
      expect(s.browsers.map((b) => b.isConnected())).toEqual([false]);
    } finally {
      // Bliebe der Abruf hängen, hinge auch das Aufräumen
      hanging.reject(new Error("Testende"));
    }
  });
});

it.skipIf(!findBrowser())(
  "die Seite eines Abrufs meldet sich nicht als „HeadlessChrome“; manche Portale lehnen das ab",
  async () => {
    const { opened, page } = await openPage(
      { executablePath: findBrowser() ?? undefined },
      { headless: true, recipeId: recipe.id, session: null },
    );
    try {
      const userAgent = await page.evaluate(() => navigator.userAgent);
      expect(userAgent).toContain(" Chrome/");
      expect(userAgent).not.toContain("Headless");
    } finally {
      await opened.close();
    }
  },
);
