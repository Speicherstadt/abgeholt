/**
 * REST für die Auswahl der Konten je Ziel (#64): Feld `accounts` beim Lesen, Anlegen und Ändern eines Ziels und
 * der Aufruf für ein Paar. Unbekannte, doppelte oder falsch getypte Kennungen werden abgelehnt, ohne zu speichern.
 * Die Eingänge am Ende stammen aus der Sicherheitsprüfung.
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

describe("REST: Konten je Ziel", () => {
  it("liest, legt an und ändert die Auswahl; ohne Angabe „alle“, damit bestehende Aufrufe wie bisher alle Konten bedienen", async () => {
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

  it("OpenAPI beschreibt die Auswahl und den Aufruf für ein Paar, damit Programme sie ohne Raten nutzen", async () => {
    const spec = (await call("GET", "/openapi.json")).json;
    expect(Object.keys(spec.paths)).toContain("/webhooks/{id}/accounts/{accountId}");
    expect(JSON.stringify(spec.components.schemas.WebhookUpdate)).toContain("discardOpen");
    expect(JSON.stringify(spec.components.schemas.WebhookUpdate)).toContain("withoutAccount");
    expect(JSON.stringify(spec.components.schemas.Webhook)).toContain("accounts");
  });
});

describe("REST: Eingänge der Auswahl", () => {
  it("Kennungen wie 0, -1, zu lang oder zu viele werden mit 400 abgelehnt und nichts gespeichert, damit keine Auswahl ins Leere zeigt", async () => {
    const a = await account("A");
    const before = (await call("GET", "/webhooks")).json.data.length;
    const many = Array.from({ length: 1001 }, (_, i) => `k${i}`);
    for (const accounts of [["0"], ["-1"], [""], ["x".repeat(101)], many, [a, 0], [true]]) {
      expect((await call("POST", "/webhooks", hook({ accounts }))).status).toBe(400);
    }
    expect((await call("GET", "/webhooks")).json.data).toHaveLength(before);
    await call("DELETE", `/accounts/${a}`);
  });

  it("Paar-Aufruf: unbekannte, riesige oder fremde Kennungen und falsche Felder → 400/404, damit die Auswahl bleibt", async () => {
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

  it("schnelle Folgeklicks (parallele Paar-Aufrufe) hinterlassen eine stimmige Auswahl, damit Merkmal und Tabelle nie auseinanderlaufen", async () => {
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

  it("Lesen, Anlegen, Ändern und der Paar-Aufruf geben keine Header-Geheimnisse aus, damit ein Token nie in einer Antwort steht", async () => {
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
