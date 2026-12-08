/**
 * REST für die Frage eines neuen Kontos (#84): POST /accounts/{id}/release ist eine Eingabe von außen. Unbekanntes
 * Konto 404, schon beantwortet 409, beides ohne Zustellung; wie die übrigen Kontoaufrufe nur aus der Oberfläche,
 * nicht mit einem API-Token und nicht von einer fremden Seite.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.ts";
import { testDir } from "./helpers.ts";

let app: Awaited<ReturnType<typeof createApp>>;
let cleanup: () => Promise<void>;

beforeAll(async () => {
  const t = await testDir("held-invoices-api");
  cleanup = t.cleanup;
  app = await createApp({ dataDir: t.dir, recipesDir: "recipes", deliveryIntervalMs: 0 });
});

afterAll(async () => {
  await app.close();
  await cleanup();
});

async function call(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = { host: "localhost" },
) {
  const url = `http://${headers.host}${path.startsWith("/api") ? path : `/api/v1${path}`}`;
  const response = await app.app.request(url, {
    method,
    headers: { ...headers, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  return { status: response.status, json: text ? JSON.parse(text) : null };
}

const deliveryCount = async () => (await call("GET", "/deliveries")).json.data.length as number;

describe("REST: POST /accounts/{id}/release", () => {
  it("beantwortet die Frage einmal; eine zweite Antwort → 409, ein unbekanntes Konto → 404, beides ohne Zustellung, damit ein doppelter Klick oder ein Tippfehler nichts schickt", async () => {
    await call("POST", "/webhooks", { name: "Steuerberatung", url: "https://stb.example/upload" });
    const id = (await call("POST", "/accounts", { recipeId: "cloudflare", name: "Cloudflare" }))
      .json.id as string;
    expect((await call("GET", `/accounts/${id}`)).json.heldInvoices).toBeNull();
    expect(await call("POST", `/accounts/${id}/release`, { send: true })).toEqual({
      status: 200,
      json: { queued: 0 },
    });
    const again = await call("POST", `/accounts/${id}/release`, { send: true });
    expect(again).toMatchObject({
      status: 409,
      json: { error: { messageCode: "account_already_released" } },
    });
    const unknown = await call("POST", "/accounts/gibt-es-nicht/release", { send: false });
    expect(unknown).toMatchObject({
      status: 404,
      json: { error: { messageCode: "account_not_found" } },
    });
    for (const body of [{}, { send: "ja" }, null])
      expect((await call("POST", `/accounts/${id}/release`, body)).status).toBe(400);
    expect(await deliveryCount()).toBe(0);
  });

  it("geht nicht mit einem API-Token und nicht von einer fremden Seite, damit nur die Oberfläche über das Senden entscheidet", async () => {
    const id = (await call("POST", "/accounts", { recipeId: "cloudflare", name: "Zweites" })).json
      .id as string;
    await call("PUT", "/settings/access", { enabled: true });
    const token = (
      await call("POST", "/settings/access/tokens", { name: "Skript", scopes: ["read", "fetch"] })
    ).json.token as string;
    const withToken = await call(
      "POST",
      `/accounts/${id}/release`,
      { send: true },
      { host: "rechner.lan", authorization: `Bearer ${token}` },
    );
    expect(withToken.status).toBe(403);
    const foreign = await call(
      "POST",
      `/accounts/${id}/release`,
      { send: true },
      { host: "localhost", origin: "https://boese.example" },
    );
    expect(foreign.status).toBe(403);
    // Das Konto ist danach noch nicht freigegeben: die Oberfläche kann die Frage beantworten
    expect((await call("POST", `/accounts/${id}/release`, { send: false })).status).toBe(200);
  });
});
