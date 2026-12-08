/**
 * Sicherheitsprüfung #64 (Konten je Ziel): Gegenproben für Eingänge der API, die die vorhandenen Tests nicht
 * abdecken. Diese Tests sind auf dem geprüften Stand grün und belegen, dass der Verdacht nicht zutrifft.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.ts";
import { testDir } from "./helpers.ts";

let app: Awaited<ReturnType<typeof createApp>>;
let cleanup: () => Promise<void>;

beforeAll(async () => {
  const t = await testDir("pruef-64-sicherheit-eingaben");
  cleanup = t.cleanup;
  app = await createApp({ dataDir: t.dir, recipesDir: "recipes", deliveryIntervalMs: 0 });
});

afterAll(async () => {
  await app.close();
  await cleanup();
});

async function call(method: string, path: string, body?: unknown) {
  const response = await app.app.request(`http://localhost/api/v1${path}`, {
    method,
    headers: { host: "localhost", ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  return { status: response.status, text, json: text ? JSON.parse(text) : null };
}

async function account(name: string) {
  return (await call("POST", "/accounts", { recipeId: "cloudflare", name })).json.id as string;
}

async function selection(id: string) {
  const list = (await call("GET", "/webhooks")).json.data as { id: string; accounts: unknown }[];
  return list.find((w) => w.id === id)?.accounts;
}

const hook = (extra: object) => ({ name: "Ziel", url: "https://ziel.example/upload", ...extra });

describe("Sicherheit #64: Eingänge der API (Gegenproben)", () => {
  it("Kennungen wie 0, -1, zu lang oder zu viele werden mit 400 abgelehnt, nichts gespeichert", async () => {
    const a = await account("A");
    const before = (await call("GET", "/webhooks")).json.data.length;
    const many = Array.from({ length: 1001 }, (_, i) => `k${i}`);
    for (const accounts of [["0"], ["-1"], [""], ["x".repeat(101)], many, [a, 0], [true]]) {
      expect((await call("POST", "/webhooks", hook({ accounts }))).status).toBe(400);
    }
    expect((await call("GET", "/webhooks")).json.data).toHaveLength(before);
    await call("DELETE", `/accounts/${a}`);
  });

  it("Paar-Aufruf: unbekannte, riesige oder fremde Kennungen und falsche Felder → 400/404, Auswahl bleibt", async () => {
    const a = await account("A");
    const id = (await call("POST", "/webhooks", hook({}))).json.id;
    const huge = encodeURIComponent("x".repeat(5000));
    expect(
      (await call("PUT", `/webhooks/${id}/accounts/${huge}`, { selected: false })).status,
    ).toBe(400);
    expect(
      (await call("PUT", `/webhooks/${id}/accounts/${a}`, { selected: false, extra: 1 })).status,
    ).toBe(400);
    expect(
      (await call("PUT", `/webhooks/${id}/accounts/${a}`, { selected: false, discardOpen: "ja" }))
        .status,
    ).toBe(400);
    expect((await call("PUT", `/webhooks/${a}/accounts/${a}`, { selected: false })).status).toBe(
      404,
    );
    expect(await selection(id)).toBe("all");
    await call("DELETE", `/webhooks/${id}`);
    await call("DELETE", `/accounts/${a}`);
  });

  it("schnelle Folgeklicks (parallele Paar-Aufrufe) hinterlassen eine stimmige Auswahl", async () => {
    const a = await account("A");
    const b = await account("B");
    const id = (await call("POST", "/webhooks", hook({}))).json.id;
    await Promise.all([
      call("PUT", `/webhooks/${id}/accounts/${a}`, { selected: false }),
      call("PUT", `/webhooks/${id}/accounts/${b}`, { selected: false }),
      call("PUT", `/webhooks/${id}/accounts/${a}`, { selected: true }),
    ]);
    const final = await selection(id);
    // Reihenfolge der Anfragen offen; B ist am Ende immer ab, daraus wird nie wieder „all“
    expect(Array.isArray(final)).toBe(true);
    expect(final).not.toContain(b);
    await call("DELETE", `/webhooks/${id}`);
    for (const acc of [a, b]) await call("DELETE", `/accounts/${acc}`);
  });

  it("Lesen, Anlegen, Ändern und der Paar-Aufruf geben keine Header-Geheimnisse aus", async () => {
    const a = await account("A");
    const secret = "Bearer geheim-pruef-64";
    const created = await call(
      "POST",
      "/webhooks",
      hook({ headers: { Authorization: secret }, accounts: [a] }),
    );
    expect(created.status).toBe(201);
    const id = created.json.id;
    const answers = [
      created,
      await call("GET", "/webhooks"),
      await call("PATCH", `/webhooks/${id}`, { accounts: "all" }),
      await call("PUT", `/webhooks/${id}/accounts/${a}`, { selected: false }),
    ];
    for (const r of answers) expect(r.text).not.toContain("geheim-pruef-64");
    await call("DELETE", `/webhooks/${id}`);
    await call("DELETE", `/accounts/${a}`);
  });
});
