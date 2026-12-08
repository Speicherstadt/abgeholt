/**
 * REST für die Auswahl der Konten je Ziel (#64): Feld `accounts` beim Lesen, Anlegen und Ändern eines Ziels und
 * der Aufruf für ein Paar. Unbekannte, doppelte oder falsch getypte Kennungen werden abgelehnt, ohne zu speichern.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.ts";
import { testDir } from "./helpers.ts";

let app: Awaited<ReturnType<typeof createApp>>;
let cleanup: () => Promise<void>;

beforeAll(async () => {
  const t = await testDir("target-accounts-api");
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
  return { status: response.status, json: text ? JSON.parse(text) : null };
}

async function account(name: string) {
  return (await call("POST", "/accounts", { recipeId: "cloudflare", name })).json.id as string;
}

const hook = (extra: object) => ({ name: "Ziel", url: "https://ziel.example/upload", ...extra });

describe("REST: Konten je Ziel", () => {
  it("liest, legt an und ändert die Auswahl; ohne Angabe „alle“", async () => {
    const a = await account("A");
    const b = await account("B");
    const plain = await call("POST", "/webhooks", hook({}));
    expect(plain).toMatchObject({ status: 201, json: { accounts: "all" } });
    const created = await call("POST", "/webhooks", hook({ accounts: [a] }));
    expect(created).toMatchObject({ status: 201, json: { accounts: [a] } });
    const id = created.json.id;
    expect(
      (await call("GET", "/webhooks")).json.data.map((w: { accounts: unknown }) => w.accounts),
    ).toEqual(expect.arrayContaining(["all", [a]]));
    expect((await call("PATCH", `/webhooks/${id}`, { accounts: "all" })).json.accounts).toBe("all");
    expect(
      (await call("PUT", `/webhooks/${id}/accounts/${b}`, { selected: false })).json.accounts,
    ).toEqual([a]);
    expect(
      (await call("PUT", `/webhooks/${id}/accounts/${b}`, { selected: true })).json.accounts,
    ).toBe("all");
    for (const w of [plain.json.id, id]) await call("DELETE", `/webhooks/${w}`);
    for (const acc of [a, b]) await call("DELETE", `/accounts/${acc}`);
  });

  it("unbekannte, doppelte und falsch getypte Kennungen → 400, nichts gespeichert, damit keine Auswahl ins Leere zeigt", async () => {
    const a = await account("A");
    const before = (await call("GET", "/webhooks")).json.data.length;
    for (const accounts of [["gibt-es-nicht"], [a, a], [1], "alle", null, {}]) {
      const response = await call("POST", "/webhooks", hook({ accounts }));
      expect(response.status, JSON.stringify(accounts)).toBe(400);
    }
    expect((await call("GET", "/webhooks")).json.data).toHaveLength(before);
    const id = (await call("POST", "/webhooks", hook({}))).json.id;
    const unknown = await call("PATCH", `/webhooks/${id}`, {
      name: "Neu",
      accounts: [a, "gibt-es-nicht"],
    });
    expect(unknown).toMatchObject({
      status: 400,
      json: { error: { messageCode: "target_account_unknown" } },
    });
    const duplicate = await call("PATCH", `/webhooks/${id}`, { name: "Neu", accounts: [a, a] });
    expect(duplicate.json.error.messageCode).toBe("target_account_duplicate");
    expect(
      (await call("GET", "/webhooks")).json.data.find((w: { id: string }) => w.id === id),
    ).toMatchObject({ name: "Ziel", accounts: "all" });
    expect(
      (await call("PUT", `/webhooks/${id}/accounts/gibt-es-nicht`, { selected: true })).status,
    ).toBe(400);
    expect((await call("PUT", `/webhooks/${id}/accounts/${a}`, { selected: "ja" })).status).toBe(
      400,
    );
    expect((await call("PUT", `/webhooks/${id}/accounts/${a}`, {})).status).toBe(400);
    expect((await call("PUT", `/webhooks/nicht-da/accounts/${a}`, { selected: true })).status).toBe(
      404,
    );
    await call("DELETE", `/webhooks/${id}`);
    await call("DELETE", `/accounts/${a}`);
  });

  it("OpenAPI beschreibt die Auswahl und den Aufruf für ein Paar", async () => {
    const spec = (await call("GET", "/openapi.json")).json;
    expect(Object.keys(spec.paths)).toContain("/webhooks/{id}/accounts/{accountId}");
    expect(JSON.stringify(spec.components.schemas.WebhookUpdate)).toContain("discardOpen");
    expect(JSON.stringify(spec.components.schemas.Webhook)).toContain("accounts");
  });
});
