/**
 * Zugang für KI-Assistenten (MCP unter /api/mcp) und Programme (REST mit Bearer-Token): ohne eingeschalteten Zugang
 * und gültiges Token nichts, Werkzeuge und Routen nur mit dem passenden Recht, jeder Aufruf im Protokoll.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.ts";
import { rateLimited } from "../src/server/mcp/server.ts";
import { benoetigtesRecht } from "../src/server/zugang-guard.ts";
import { testDir } from "./helpers.ts";

let app: Awaited<ReturnType<typeof createApp>>;
let cleanup: () => Promise<void>;

beforeAll(async () => {
  const t = await testDir("zugang");
  cleanup = t.cleanup;
  app = await createApp({ dataDir: t.dir, recipesDir: "recipes", deliveryIntervalMs: 0 });
  await app.service.createAccount({
    recipeId: "cloudflare",
    name: "Cloudflare",
    secrets: { token: "x" },
  });
});

afterAll(async () => {
  await app.close();
  await cleanup();
});

/** Aus der Oberfläche (localhost, ohne Token) */
async function ui(method: string, path: string, body?: unknown) {
  const response = await app.app.request(`http://localhost/api/v1${path}`, {
    method,
    headers: { host: "localhost", ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  return { status: response.status, json: text ? JSON.parse(text) : null };
}

/** Mit Token, von einem anderen Rechner (Host nicht localhost) */
async function mitToken(token: string, method: string, path: string, body?: unknown) {
  const response = await app.app.request(`http://rechner.lan${path}`, {
    method,
    headers: {
      host: "rechner.lan",
      authorization: `Bearer ${token}`,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, text: await response.text() };
}

/** Eine JSON-RPC-Nachricht an /api/mcp */
async function mcp(token: string, method: string, params: unknown = {}) {
  const response = await app.app.request("http://localhost/api/mcp", {
    method: "POST",
    headers: {
      host: "localhost",
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const text = await response.text();
  return { status: response.status, json: text ? JSON.parse(text) : null };
}

const neuesToken = async (scopes: string[]) =>
  (await ui("POST", "/settings/access/tokens", { name: `Test ${scopes.join("+")}`, scopes })).json
    .token as string;

describe("Zugang mit API-Token", () => {
  it("ist ausgeschaltet, bis man ihn einschaltet; das Token steht nur einmal im Klartext", async () => {
    const angelegt = await ui("POST", "/settings/access/tokens", {
      name: "Claude Code",
      scopes: ["lesen"],
    });
    expect(angelegt.status).toBe(201);
    expect(angelegt.json.token).toMatch(/^abg_/);
    expect(JSON.stringify((await ui("GET", "/settings/access")).json)).not.toContain(
      angelegt.json.token,
    );

    expect((await mitToken(angelegt.json.token, "GET", "/api/v1/accounts")).status).toBe(401);
    await ui("PUT", "/settings/access", { enabled: true });
    expect((await mitToken(angelegt.json.token, "GET", "/api/v1/accounts")).status).toBe(200);
    expect((await mitToken("abg_falsch", "GET", "/api/v1/accounts")).status).toBe(401);
  });

  it("REST nur mit dem passenden Recht, nie die Einstellungen; alles im Protokoll", async () => {
    const lesen = await neuesToken(["lesen"]);
    const abrufen = await neuesToken(["abrufen"]);
    const account = (await ui("GET", "/accounts")).json.data[0].id;

    expect((await mitToken(lesen, "GET", "/api/v1/invoices")).status).toBe(200);
    expect((await mitToken(lesen, "POST", "/api/v1/runs/all")).status).toBe(403);
    expect((await mitToken(abrufen, "GET", "/api/v1/invoices")).status).toBe(403);
    expect((await mitToken(lesen, "GET", "/api/v1/settings/access")).status).toBe(403);
    expect((await mitToken(lesen, "POST", "/api/v1/accounts", {})).status).toBe(403);
    expect(benoetigtesRecht("POST", `/api/v1/accounts/${account}/runs`)).toBe("abrufen");
    expect(benoetigtesRecht("DELETE", `/api/v1/accounts/${account}`)).toBeNull();

    const calls = (await ui("GET", "/settings/access")).json.calls;
    expect(calls[0]).toMatchObject({ was: "GET /api/v1/invoices", ok: true });
  });

  it("MCP: Werkzeuge je nach Recht, Aufrufe mit Antwort und Protokoll", async () => {
    const lesen = await neuesToken(["lesen"]);
    const beides = await neuesToken(["lesen", "abrufen"]);

    expect((await mcp("abg_falsch", "tools/list")).status).toBe(401);
    const init = await mcp(lesen, "initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    });
    expect(init.json.result.serverInfo.name).toBe("abgeholt");

    const namen = async (token: string) =>
      (await mcp(token, "tools/list")).json.result.tools.map((t: { name: string }) => t.name);
    expect(await namen(lesen)).toEqual(["uebersicht", "konten", "rechnungen", "zustellungen"]);
    expect(await namen(beides)).toContain("abrufen");

    const uebersicht = await mcp(lesen, "tools/call", { name: "uebersicht", arguments: {} });
    const daten = JSON.parse(uebersicht.json.result.content[0].text);
    expect(daten.konten[0]).toMatchObject({ name: "Cloudflare", letzterAbruf: "noch nie" });

    const fehlt = await mcp(beides, "tools/call", {
      name: "code_eingeben",
      arguments: { konto: "Cloudflare", code: "1" },
    });
    expect(fehlt.json.result.isError).toBe(true);
    expect(fehlt.json.result.content[0].text).toContain("wartet auf keinen Code");

    const calls = (await ui("GET", "/settings/access")).json.calls;
    expect(calls[0]).toMatchObject({ was: "code_eingeben", ok: false });
    expect(calls[1]).toMatchObject({ was: "uebersicht", ok: true });
  });

  it("widerrufene Tokens gelten nicht mehr", async () => {
    const angelegt = (
      await ui("POST", "/settings/access/tokens", { name: "Weg", scopes: ["lesen"] })
    ).json;
    expect((await mitToken(angelegt.token, "GET", "/api/v1/accounts")).status).toBe(200);
    expect((await ui("DELETE", `/settings/access/tokens/${angelegt.id}`)).status).toBe(204);
    expect((await mitToken(angelegt.token, "GET", "/api/v1/accounts")).status).toBe(401);
  });

  it("begrenzt die Aufrufe je Token und Minute", () => {
    const jetzt = 1_000_000;
    expect(rateLimited("t-limit", jetzt, 120)).toBe(false);
    expect(rateLimited("t-limit", jetzt + 1)).toBe(true);
    expect(rateLimited("t-limit", jetzt + 60_001)).toBe(false);
  });
});
