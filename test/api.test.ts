/**
 * REST unter /api/v1: jeder Bereich einmal durch, mit Fehlerform und Host-Schutz. Die Abläufe dahinter prüft
 * service.test.ts; hier geht es um Routen, Schemas und Statuscodes.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.ts";
import { testDir } from "./helpers.ts";

let app: Awaited<ReturnType<typeof createApp>>;
let cleanup: () => Promise<void>;

beforeAll(async () => {
  const t = await testDir("api");
  cleanup = t.cleanup;
  app = await createApp({ dataDir: t.dir, recipesDir: "recipes", deliveryIntervalMs: 0 });
});

afterAll(async () => {
  await app.close();
  await cleanup();
});

async function call(method: string, path: string, body?: unknown, host = "localhost") {
  const response = await app.app.request(`http://localhost/api/v1${path}`, {
    method,
    headers: { host, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  return { status: response.status, json: text ? JSON.parse(text) : null };
}

describe("REST", () => {
  it("Rezepte und OpenAPI", async () => {
    expect((await call("GET", "/recipes")).json.data.map((r: { id: string }) => r.id)).toContain(
      "cloudflare",
    );
    const recipes: { id: string; country: string | null }[] = (await call("GET", "/recipes")).json
      .data;
    expect(recipes.find((r) => r.id === "amazon-de")?.country).toBe("de");
    expect(recipes.find((r) => r.id === "cloudflare")?.country).toBeNull();
    const spec = await call("GET", "/openapi.json");
    expect(spec.json.openapi).toBe("3.1.0");
    expect(Object.keys(spec.json.paths)).toContain("/accounts/{id}/runs");
  });

  it("Konten anlegen, lesen, ändern, löschen; Geheimnisse nur als Namen", async () => {
    const created = await call("POST", "/accounts", {
      recipeId: "cloudflare",
      name: "CF",
      secrets: { token: "geheim" },
    });
    expect(created.status).toBe(201);
    expect(JSON.stringify(created.json)).not.toContain("geheim");
    const id = created.json.id;
    expect((await call("GET", `/accounts/${id}`)).json.secretNames).toEqual(["token"]);
    expect((await call("PATCH", `/accounts/${id}`, { name: "CF2" })).json.name).toBe("CF2");
    expect((await call("GET", "/accounts")).json.data).toHaveLength(1);
    expect((await call("DELETE", `/accounts/${id}`)).status).toBe(204);
  });

  it("Startdatum beim Anlegen setzen und lesen, danach nicht änderbar", async () => {
    const created = await call("POST", "/accounts", {
      recipeId: "cloudflare",
      name: "CF",
      secrets: { token: "geheim" },
      startDate: "2026-11-10",
    });
    expect(created).toMatchObject({ status: 201, json: { startDate: "2026-11-10" } });
    const id = created.json.id;
    expect((await call("GET", `/accounts/${id}`)).json.startDate).toBe("2026-11-10");
    expect(
      (await call("PATCH", `/accounts/${id}`, { startDate: "2025-01-01" })).json.error.code,
    ).toBe("validation_failed");
    expect((await call("GET", `/accounts/${id}`)).json.startDate).toBe("2026-11-10");
    for (const startDate of ["2026-13-01", "10.11.2026", ""])
      expect(
        (await call("POST", "/accounts", { recipeId: "cloudflare", name: "X", startDate })).status,
      ).toBe(400);
    const without = await call("POST", "/accounts", { recipeId: "cloudflare", name: "Ohne" });
    expect(without.json.startDate).toBeNull();
    for (const a of [id, without.json.id])
      expect((await call("DELETE", `/accounts/${a}`)).status).toBe(204);
  });

  it("Fehler in einer Form", async () => {
    expect(await call("POST", "/accounts", { recipeId: "gibtsnicht", name: "x" })).toMatchObject({
      status: 400,
      json: { error: { code: "validation_failed" } },
    });
    expect(await call("GET", "/accounts/unbekannt")).toMatchObject({
      status: 404,
      json: { error: { code: "not_found" } },
    });
    expect((await call("POST", "/accounts", { recipeId: "cloudflare" })).status).toBe(400);
  });

  it("Rechnungen, Abrufe und Zustellungen auflisten", async () => {
    expect((await call("GET", "/invoices")).json).toMatchObject({ data: [], total: 0 });
    expect((await call("GET", "/runs?limit=5")).status).toBe(200);
    expect((await call("GET", "/deliveries")).status).toBe(200);
  });

  it("Webhooks: Header nur als Namen, Platzhalter geprüft", async () => {
    const created = await call("POST", "/webhooks", {
      name: "H",
      url: "https://h.example/{{recipe}}",
      headers: { A: "b" },
    });
    expect(created.json.headerNames).toEqual(["A"]);
    expect(
      (await call("POST", "/webhooks", { name: "X", url: "https://h.example/{{unbekannt}}" }))
        .status,
    ).toBe(400);
    expect(
      (await call("PATCH", `/webhooks/${created.json.id}`, { enabled: false })).json.enabled,
    ).toBe(false);
    expect((await call("POST", `/webhooks/${created.json.id}/send-existing`)).json).toEqual({
      queued: 0,
    });
    expect((await call("GET", "/webhooks")).json.placeholders).toHaveProperty("invoice_id");
    expect((await call("DELETE", `/webhooks/${created.json.id}`)).status).toBe(204);
  });

  it("Postfach: ohne Passwort zurück, entfernen", async () => {
    expect((await call("GET", "/settings/mail")).json).toMatchObject({
      data: null,
      presets: { gmail: { port: 993 } },
    });
    const saved = await call("PUT", "/settings/mail", {
      host: "imap.example",
      port: 993,
      user: "u",
      password: "p",
    });
    expect(saved.json).toEqual({
      host: "imap.example",
      port: 993,
      user: "u",
      folder: "INBOX",
      hasPassword: true,
    });
    expect((await call("DELETE", "/settings/mail")).status).toBe(204);
  });

  it("Übersicht und alle abrufen (ohne Konten: nichts eingereiht)", async () => {
    expect((await call("GET", "/overview")).json).toEqual({
      accountsNeedingAttention: 0,
      failedDeliveries: 0,
      fetchingAll: false,
    });
    expect(await call("POST", "/runs/all")).toMatchObject({ status: 202, json: { queued: 0 } });
  });

  it("nur von localhost", async () => {
    expect((await call("GET", "/recipes", undefined, "evil.example")).status).toBe(403);
  });
});
