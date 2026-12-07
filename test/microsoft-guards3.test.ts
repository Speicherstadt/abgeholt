/**
 * Review #85, Runde 4: fehlende Tests. Grün auf d88dcdf, rot, sobald die genannte Regel fehlt. Nachgebauter Endpunkt
 * von Microsoft, echter Server und selbst gebaute Oberfläche (Chromium von Playwright, englisch). Kein Netz zu
 * Microsoft, erfundene Werte.
 */
import { type Browser, chromium } from "playwright";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import en from "../messages/en.json" with { type: "json" };
import { createApp } from "../src/server/app.ts";
import { openDb } from "../src/server/db/index.ts";
import { loadCipher } from "../src/server/secrets.ts";
import { createService } from "../src/server/service.ts";
import { testDir, until } from "./helpers.ts";
import { buildUi } from "./ui-build.ts";

const CLIENT_ID = "11111111-2222-3333-4444-555555555555";
const STATUS_PATH = "/api/v1/settings/mail/microsoft";

type Reply = Record<string, unknown>;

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

describe("Stand des Verbindens nach dem Scheitern", () => {
  it("Microsoft lehnt mit unbekanntem Fehler ab: ohne `detail` im Stand fehlt Microsofts Antwort (Fehler und AADSTS-Code) in der Oberfläche", async () => {
    const t = await testDir("ms-guards3-detail");
    const db = openDb(`${t.dir}/abgeholt.db`);
    const service = createService({
      db,
      dataDir: t.dir,
      recipes: new Map(),
      cipher: await loadCipher(t.dir),
      now: () => new Date("2026-12-07T10:00:00Z"),
      fetch: fakeMicrosoft([{ error: "invalid_request", error_codes: [9002313] }]),
    });
    try {
      await service.startMicrosoft({ user: "ich@outlook.com", clientId: CLIENT_ID });
      await until(
        () => service.getMicrosoftStatus().status,
        (s) => s === "failed",
      );
      const status = service.getMicrosoftStatus();
      expect(status.messageCode).toBe("microsoft_refused");
      expect(status.detail).toBe("invalid_request (AADSTS9002313)");
    } finally {
      service.cancelMicrosoft();
      await service.idle();
      db.$client.close();
      await t.cleanup();
    }
  });
});

describe("Abfrage des Stands in der Oberfläche", () => {
  let uiDir: string;
  let removeUi: () => Promise<void>;
  let browser: Browser;
  let stop: () => Promise<void> = async () => {};

  beforeAll(async () => {
    const t = await testDir("ms-guards3-ui-dist");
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

  it("abgebrochen, während eine Abfrage des Stands noch läuft: ohne zweite Prüfung nach der Antwort erscheint danach „abgelehnt“", async () => {
    const replies: Reply[] = [];
    const t = await testDir("ms-guards3-ui");
    const app = await createApp({
      dataDir: t.dir,
      recipesDir: "recipes",
      uiDir,
      deliveryIntervalMs: 0,
      fetch: fakeMicrosoft(replies),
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
    let answered = () => {};
    const answeredPromise = new Promise<void>((r) => (answered = r));
    let first = true;
    // Die erste Abfrage holt den Stand „declined“ vom Server, kommt aber erst nach dem Abbrechen an
    await page.route(`**${STATUS_PATH}`, async (route) => {
      if (route.request().method() !== "GET" || !first) return route.continue();
      first = false;
      replies.push({ error: "authorization_declined" });
      await new Promise((r) => setTimeout(r, 300));
      const response = await route.fetch();
      answered();
      await new Promise((r) => setTimeout(r, 1500));
      await route.fulfill({ response }).catch(() => {});
    });
    await page.goto(`http://127.0.0.1:${server.port}/#settings/fetching`);
    await page.getByLabel("Provider").selectOption("microsoft");
    await page.getByLabel("Email address").fill("ich@firma.test");
    await page.getByLabel("Client ID (application ID)").fill(CLIENT_ID);
    await page.getByRole("button", { name: en.microsoft_connect }).click();
    await page.getByText("ABCD-1234").waitFor();
    await answeredPromise;
    await page.getByRole("button", { name: en.cancel, exact: true }).click();
    await page.waitForTimeout(2500);
    expect(await page.textContent("body")).not.toContain(en.microsoft_declined);
  });
});
