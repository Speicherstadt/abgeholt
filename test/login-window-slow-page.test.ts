/**
 * Login-Fenster bei langsamer Login-Seite (#133, aus der Prüfung): Kehrt die Prüfung nach „Abbrechen“ oder nach Ablauf
 * der Frist mit false zurück, darf das Fenster nicht erst die Login-Seite neu laden. Ein lokaler Server liefert die Login-Seite
 * beim zweiten Mal erst nach 8 Sekunden; headless Chromium über CDP, ohne Portal.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { defineBrowserRecipe } from "../src/recipe/contract.ts";
import { interactiveLogin } from "../src/recipe/login-window.ts";
import { launchCdpBrowser } from "./cdp-browser.ts";

const SLOW_MS = 8000;
let cdp: Awaited<ReturnType<typeof launchCdpBrowser>>;
let cdpEndpoint: string;
let server: Server;
let base: string;
let startRequests = 0;
let checking: (() => void) | null = null;
/** Wann die Prüfung durch das Signal endete; null, solange sie läuft */
let abortedAt: number | null = null;

beforeAll(async () => {
  cdp = await launchCdpBrowser("login-window-slow-page");
  cdpEndpoint = cdp.endpoint;
  server = createServer((req, res) => {
    const send = () => {
      res.writeHead(200, { "content-type": "text/html" });
      res.end("<html><body>ok</body></html>");
    };
    // Login-Seite (ohne Login-Wort im Pfad): beim ersten Mal schnell, danach langsam
    if (req.url === "/start") {
      startRequests += 1;
      if (startRequests === 1) send();
      else setTimeout(send, SLOW_MS);
      return;
    }
    send();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
// Jeder Test öffnet die Login-Seite zuerst schnell
beforeEach(() => {
  startRequests = 0;
  abortedAt = null;
});
afterAll(async () => {
  server.closeAllConnections();
  server.close();
  await cdp.close();
});

const makeRecipe = () =>
  defineBrowserRecipe({
    id: "langsam-de",
    name: "Langsam",
    version: "1.0.0",
    loginUrl: `${base}/start`,
    async isLoggedIn({ page, signal }) {
      // Die Prüfung führt auf eine Seite außerhalb des Logins und wartet dann auf den Abbruch
      await page.goto(`${base}/konto`);
      checking?.();
      return new Promise<boolean>((resolve) => {
        const fallback = setTimeout(() => resolve(false), 10_000);
        const onAbort = () => {
          abortedAt = Date.now();
          clearTimeout(fallback);
          resolve(false);
        };
        // Unter Last kann die Frist schon vorbei sein; dann kommt kein „abort“ mehr
        if (signal.aborted) onAbort();
        else signal.addEventListener("abort", onAbort);
      });
    },
    async listInvoices() {
      return [];
    },
    async download() {
      throw new Error("nicht gebraucht");
    },
  });

/** Wartet, bis das Fenster die Prüfung aufruft und ihre Seite geladen ist */
const checkStarted = () =>
  new Promise<void>((resolve) => {
    checking = () => {
      checking = null;
      resolve();
    };
  });

it("„Abbrechen“ während der Prüfung endet sofort, sonst lädt das Fenster erst die langsame Login-Seite neu", async () => {
  const cancel = new AbortController();
  const started = checkStarted();
  const result = interactiveLogin({
    recipe: makeRecipe(),
    session: null,
    browser: { cdpEndpoint },
    signal: cancel.signal,
  });
  await started;
  expect(abortedAt).toBeNull();
  const cancelledAt = Date.now();
  cancel.abort();
  expect(await result).toMatchObject({ status: "cancelled", messageCode: "login_cancelled" });
  expect(Date.now() - cancelledAt).toBeLessThan(3000);
});

it("Frist läuft während der Prüfung ab: „Zeit abgelaufen“ zur Frist, sonst lädt das Fenster erst die langsame Login-Seite neu", async () => {
  const started = checkStarted();
  const begin = Date.now();
  const result = interactiveLogin({
    recipe: makeRecipe(),
    session: null,
    browser: { cdpEndpoint },
    timeoutMs: 3000,
  });
  await started;
  const checkedAt = Date.now();
  expect(await result).toMatchObject({ status: "timeout", messageCode: "login_timeout" });
  // Ab der Prüfung höchstens 1,5 s bis zur Frist, das Verbinden davor zählt nicht; mit Neuladen wären es mindestens 8 s
  expect(Date.now() - checkedAt).toBeLessThan(5500);
  // Die Frist beginnt nach `begin`: Das Signal darf nicht früher abbrechen (100 ms Spielraum für ungenaue Timer)
  expect(abortedAt! - begin).toBeGreaterThanOrEqual(2900);
  expect(startRequests).toBe(1);
});
