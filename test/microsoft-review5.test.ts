/**
 * Review #85, Runde 6: Befunde, die auf 344c4a7 rot sind. Nachgebauter Endpunkt von Microsoft, echter Server und
 * selbst gebaute Oberfläche (Chromium von Playwright, englisch). Kein Netz zu Microsoft, erfundene Werte.
 */
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, describe, it } from "vitest";
import en from "../messages/en.json" with { type: "json" };
import { createApp } from "../src/server/app.ts";
import { testDir, until } from "./helpers.ts";
import { buildUi } from "./ui-build.ts";

const CLIENT_ID = "11111111-2222-3333-4444-555555555555";

type Reply = Record<string, unknown>;

const granted = (access: string, refresh: string, expiresIn = 3600): Reply => ({
  token_type: "Bearer",
  expires_in: expiresIn,
  access_token: access,
  refresh_token: refresh,
});

/** Gerätecode, dann die Antworten auf token der Reihe nach (leer: authorization_pending) */
function fakeMicrosoft(tokenReplies: Reply[]) {
  return (async (input: RequestInfo | URL) => {
    const url = String(input);
    const reply = (value: Reply) =>
      new Response(JSON.stringify(value), {
        status: value.error ? 400 : 200,
        headers: { "content-type": "application/json" },
      });
    if (url.endsWith("/oauth2/v2.0/devicecode")) {
      return reply({
        device_code: "dc-Geheim",
        user_code: "ABCD-1234",
        verification_uri: "https://microsoft.com/devicelogin",
        expires_in: 900,
        interval: 0,
      });
    }
    if (url.endsWith("/oauth2/v2.0/token")) {
      return reply(tokenReplies.shift() ?? { error: "authorization_pending" });
    }
    throw new Error(`Unerwarteter Aufruf: ${url}`);
  }) as typeof fetch;
}

const STATUS_PATH = "/api/v1/settings/mail/microsoft";

/**
 * Hält die nächste Abfrage des Stands der Oberfläche auf: Die Antwort des Servers wird sofort geholt (Stand von jetzt)
 * und erst nach `ms` ausgeliefert; ohne `ms` nie (hängende Verbindung).
 */
async function holdNextStatus(page: Page, ms?: number) {
  let armed = true;
  await page.route(`**${STATUS_PATH}`, async (route) => {
    if (!armed || route.request().method() !== "GET") return route.fallback();
    armed = false;
    if (ms === undefined) return; // nie beantwortet
    const response = await route.fetch();
    await new Promise((r) => setTimeout(r, ms));
    await route.fulfill({ response }).catch(() => {});
  });
}

describe("Mit Microsoft verbinden in der Oberfläche, Runde 6", () => {
  let uiDir: string;
  let removeUi: () => Promise<void>;
  let browser: Browser;
  let stop: () => Promise<void> = async () => {};

  beforeAll(async () => {
    const t = await testDir("ms-r5-ui-dist");
    removeUi = t.cleanup;
    uiDir = `${t.dir}/dist`;
    await buildUi(uiDir);
    browser = await chromium.launch();
  });

  afterAll(async () => {
    await browser.close();
    await removeUi();
  });

  afterEach(async () => {
    await stop();
    stop = async () => {};
  });

  async function open(tokenReplies: Reply[], prepare?: (page: Page) => Promise<unknown>) {
    const t = await testDir("ms-r5-ui");
    const app = await createApp({
      dataDir: t.dir,
      recipesDir: "recipes",
      uiDir,
      deliveryIntervalMs: 0,
      fetch: fakeMicrosoft(tokenReplies),
    });
    const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: app.app.fetch });
    const context = await browser.newContext({ locale: "en-US" });
    stop = async () => {
      await context.close();
      server.stop(true);
      await app.close();
      await t.cleanup();
    };
    await context.addInitScript(() => localStorage.setItem("PARAGLIDE_LOCALE", "en"));
    const page = await context.newPage();
    await prepare?.(page);
    const base = `http://127.0.0.1:${server.port}`;
    await page.goto(`${base}/#settings/fetching`);
    await page.getByLabel("Provider").selectOption("microsoft");
    await page.getByLabel("Email address").fill("ich@firma.test");
    await page.getByLabel("Client ID (application ID)").fill(CLIENT_ID);
    return { page, base };
  }

  const connect = (page: Page) => page.getByRole("button", { name: en.microsoft_connect }).click();

  it("Abfrage des Stands hängt (Verbindung weg), ohne Tabwechsel: ohne Zeitlimit fragt die Seite nie wieder und die Bestätigung erscheint nie", async () => {
    const replies: Reply[] = [];
    const { page, base } = await open(replies);
    // Die erste Abfrage nach dem Verbinden bekommt nie eine Antwort
    await holdNextStatus(page);
    await connect(page);
    await page.getByText("ABCD-1234").waitFor();
    await page.waitForTimeout(2500);
    replies.push(granted("at-1", "rt-1"));
    await until(
      async () => (await (await page.request.get(`${base}/api/v1/settings/mail`)).json()).data,
      (d) => Boolean(d?.microsoft),
    );
    // Nach dem Zeitlimit (10 s) fragt die Seite neu
    await page
      .getByText(en.microsoft_connected_badge, { exact: true })
      .waitFor({ timeout: 15_000 });
  });

  it("Abfrage des Stands hängt (Verbindung weg), Tabwechsel und neu verbunden: sonst wartet jede spätere Abfrage auf die hängende und die Bestätigung erscheint nie", async () => {
    const replies: Reply[] = [];
    const { page, base } = await open(replies);
    // Die nächste Abfrage (die erste nach dem Verbinden) bekommt nie eine Antwort
    await holdNextStatus(page);
    await connect(page);
    await page.getByText("ABCD-1234").waitFor();
    await page.waitForTimeout(2500);
    // Tabwechsel und zurück: früher fing die Seite danach frisch an
    await page.goto(`${base}/#settings/forwarding`);
    await page.waitForTimeout(300);
    await page.goto(`${base}/#settings/fetching`);
    await page.waitForTimeout(300);
    // Seit 1caa1c1 stehen Code und Link nach der Rückkehr wieder da (der Server wartet noch); sonst neu verbinden
    const code = page.getByText("ABCD-1234");
    await code.waitFor({ timeout: 3000 }).catch(() => {});
    if (!(await code.isVisible())) {
      await page.getByLabel("Provider").selectOption("microsoft");
      await page.getByLabel("Email address").fill("ich@firma.test");
      await page.getByLabel("Client ID (application ID)").fill(CLIENT_ID);
      await connect(page);
      await code.waitFor();
    }
    replies.push(granted("at-1", "rt-1"));
    await until(
      async () => (await (await page.request.get(`${base}/api/v1/settings/mail`)).json()).data,
      (d) => Boolean(d?.microsoft),
    );
    await page.getByText(en.microsoft_connected_badge, { exact: true }).waitFor({ timeout: 6000 });
  });
});
