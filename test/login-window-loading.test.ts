/**
 * Login-Fenster, während die Login-Seite noch lädt (#248): Schließt der Nutzer das Fenster, scheitert das Laden.
 * Gemeldet wird dann das Schließen, nicht „fehlgeschlagen“ mit dem Text des Browsers. „Abbrechen“ beendet das Laden
 * nicht; scheitert es danach, zählt der Abbruch. Ein lokaler Server hält die Antwort zurück; headless Chromium über CDP,
 * ohne Portal.
 */
import { createServer, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it } from "vitest";
import { defineBrowserRecipe } from "../src/recipe/contract.ts";
import { interactiveLogin } from "../src/recipe/login-window.ts";
import { launchCdpBrowser } from "./cdp-browser.ts";

let cdp: Awaited<ReturnType<typeof launchCdpBrowser>>;
let server: Server;
let base: string;
let loading: ((response: ServerResponse) => void) | null = null;

beforeAll(async () => {
  cdp = await launchCdpBrowser("login-window-loading");
  server = createServer((req, res) => {
    if (req.url === "/login/leer") return res.writeHead(204).end();
    // Mit „halb“ steht schon ein Teil der Seite da, sonst wartet der Browser noch auf die Antwort
    if (req.url === "/login/halb") {
      res.writeHead(200, { "content-type": "text/html" });
      res.write(`<html><body>lädt${" ".repeat(2048)}`);
    }
    loading?.(res);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  server.closeAllConnections();
  server.close();
  await cdp.close();
});

const recipeAt = (loginUrl: string) =>
  defineBrowserRecipe({
    id: "laedt-de",
    name: "Lädt",
    version: "1.0.0",
    loginUrl,
    async isLoggedIn() {
      return false;
    },
    async listInvoices() {
      return [];
    },
    async download() {
      throw new Error("nicht gebraucht");
    },
  });

const open = (loginUrl: string, signal?: AbortSignal) =>
  interactiveLogin({
    recipe: recipeAt(loginUrl),
    session: null,
    browser: { cdpEndpoint: cdp.endpoint },
    signal,
  });

/** Kennungen der offenen Tabs, direkt vom Browser */
async function tabs() {
  const list = (await (await fetch(`${cdp.endpoint}/json/list`)).json()) as {
    id: string;
    type: string;
  }[];
  return list.filter((t) => t.type === "page").map((t) => t.id);
}

/** Öffnet das Fenster und wartet, bis die Anfrage beim Server ist; die Antwort bleibt aus */
async function openLoading(path: string, signal?: AbortSignal) {
  const before = await tabs();
  const requested = new Promise<ServerResponse>((resolve) => {
    loading = resolve;
  });
  const result = open(base + path, signal);
  const response = await requested;
  const [tab] = (await tabs()).filter((id) => !before.includes(id));
  return { result, response, tab };
}

it.each([
  ["vor der ersten Antwort", "/login"],
  ["nach einem Teil der Seite", "/login/halb"],
])("Fenster geschlossen %s: „Fenster geschlossen“", async (_name, path) => {
  const { result, tab } = await openLoading(path);
  // Von außen wie der Nutzer, nicht über die Verbindung des Login-Fensters
  await fetch(`${cdp.endpoint}/json/close/${tab}`);
  expect(await result).toEqual({
    status: "cancelled",
    messageCode: "login_window_closed",
    message: "Fenster geschlossen, bevor die Anmeldung fertig war",
  });
});

it("„Abbrechen“, danach scheitert das Laden: „abgebrochen“", async () => {
  const cancel = new AbortController();
  const { result, response } = await openLoading("/login", cancel.signal);
  cancel.abort();
  response.destroy();
  expect(await result).toEqual({
    status: "cancelled",
    messageCode: "login_cancelled",
    message: "Abgebrochen",
  });
});

it("Login-Seite nicht erreichbar: bleibt „fehlgeschlagen“ mit dem Grund", async () => {
  const unused = createServer();
  await new Promise<void>((resolve) => unused.listen(0, "127.0.0.1", resolve));
  const { port } = unused.address() as AddressInfo;
  await new Promise((resolve) => unused.close(resolve));
  expect(await open(`http://127.0.0.1:${port}/login`)).toMatchObject({
    status: "failed",
    messageCode: "login_failed",
    detail: expect.stringContaining("net::ERR_CONNECTION_REFUSED"),
  });
});

it("Laden gescheitert, danach schließt der Nutzer die Fehlerseite: bleibt „fehlgeschlagen“ mit dem Grund", async () => {
  const { result, response, tab } = await openLoading("/login");
  response.destroy();
  await new Promise((resolve) => setTimeout(resolve, 300));
  await fetch(`${cdp.endpoint}/json/close/${tab}`);
  expect(await result).toMatchObject({
    status: "failed",
    messageCode: "login_failed",
    detail: expect.stringContaining("net::ERR_EMPTY_RESPONSE"),
  });
});

// Denselben Fehler meldet der Browser, wenn das Fenster beim Laden schließt
it("Login-Seite ohne Inhalt (HTTP 204, net::ERR_ABORTED) bei offenem Fenster: bleibt „fehlgeschlagen“", async () => {
  expect(await open(`${base}/login/leer`)).toMatchObject({
    status: "failed",
    messageCode: "login_failed",
    detail: expect.stringContaining("net::ERR_ABORTED"),
  });
});
