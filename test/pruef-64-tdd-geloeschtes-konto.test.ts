/**
 * Prüfung #64 (unabhängiges TDD-Review): offene Zustellungen eines gelöschten Kontos an ein Ziel mit Auswahl, und
 * die Eindeutigkeit je Paar in webhook_accounts. Nach Auftrag geht eine Rechnung ohne Konto nur an Ziele mit „alle
 * Konten“ (Verhalten 3); ein Ziel, dessen angehakte Konten alle gelöscht sind, bekommt nichts (Prüfkriterium 5);
 * verworfen und nachgefragt wird beim Abwählen (Verhalten 7), nicht beim Anhaken.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defineApiRecipe } from "../src/recipe/contract.ts";
import { type Db, openDb } from "../src/server/db/index.ts";
import { loadCipher } from "../src/server/secrets.ts";
import { createService, type Service } from "../src/server/service.ts";
import { testDir } from "./helpers.ts";

const pdf = (text: string) => new TextEncoder().encode(`%PDF-1.4\n% ${text}\n%%EOF\n`);

const recipe = defineApiRecipe({
  id: "beispiel",
  name: "Beispiel",
  version: "1.0.0",
  secrets: [{ name: "token", label: "API-Token" }],
  async listInvoices({ secrets }) {
    return [
      { id: `${secrets.token}-2`, date: "2026-11-02", total: 100, title: "November" },
      { id: `${secrets.token}-1`, date: "2026-10-02", total: 100, title: "Oktober" },
    ];
  },
  async download(_ctx, invoice) {
    return { bytes: pdf(invoice.id), filename: `${invoice.id}.pdf` };
  },
});

let service: Service;
let db: Db;
let cleanup: () => Promise<void>;
let answer: () => number;
let clock: Date;

beforeEach(async () => {
  const t = await testDir("pruef-64-geloescht");
  cleanup = t.cleanup;
  answer = () => 201;
  clock = new Date("2026-12-01T10:00:00Z");
  db = openDb(`${t.dir}/abgeholt.db`);
  service = createService({
    db,
    dataDir: t.dir,
    recipes: new Map([["beispiel", { recipe, readme: null }]]),
    cipher: await loadCipher(t.dir),
    now: () => clock,
    fetch: (async () => new Response("{}", { status: answer() })) as unknown as typeof fetch,
  });
});

afterEach(async () => {
  await service.idle();
  db.$client.close();
  await cleanup();
});

const account = (name: string, token: string) =>
  service.createAccount({ recipeId: "beispiel", name, secrets: { token } });

async function fetchInvoices(accountId: string) {
  await service.startRun(accountId, { since: "2026-01-01" });
  await service.idle();
}

const target = (name: string, accounts: "all" | string[]) =>
  service.createWebhook({ name, url: `https://${name.toLowerCase()}.example/upload`, accounts });

const deliveredTo = (webhookId: string, status?: "pending" | "sent" | "failed") =>
  service
    .listDeliveries({ webhookId, ...(status ? { status } : {}) })
    .map((d) => d.externalInvoiceId)
    .sort();

describe("Gelöschtes Konto mit offenen Zustellungen an ein Ziel mit Auswahl", () => {
  it("ein Konto anhaken fragt nicht nach dem Verwerfen, sonst verlangt das Hinzufügen eines Kontos eine Bestätigung zum Löschen", async () => {
    const a = await account("A", "a");
    const b = await account("B", "b");
    const c = await account("C", "c");
    await account("D", "d");
    const hook = await target("Ziel", [a.id, b.id]);
    answer = () => 400; // gescheitert, bleibt in der Liste
    await fetchInvoices(a.id);
    expect(deliveredTo(hook.id, "failed")).toEqual(["a-1", "a-2"]);
    service.deleteAccount(a.id);
    expect((await service.getWebhook(hook.id)).accounts).toEqual([b.id]);

    // Nur anhaken: C kommt dazu, nichts wird abgewählt
    const after = await service.setWebhookAccount(hook.id, c.id, { selected: true });
    expect(after.accounts).toEqual([b.id, c.id].sort());
  });

  it("ein Ziel, dessen angehakte Konten alle gelöscht sind, bekommt nichts mehr, auch keine schon wartende Rechnung", async () => {
    const a = await account("A", "a");
    const onlyA = await target("NurA", [a.id]);
    answer = () => 500; // wartet auf den nächsten Versuch
    await fetchInvoices(a.id);
    expect(deliveredTo(onlyA.id, "pending")).toEqual(["a-1", "a-2"]);
    service.deleteAccount(a.id);
    expect((await service.getWebhook(onlyA.id)).accounts).toEqual([]);

    // Später ist das Ziel wieder erreichbar und die Wiederholung fällig
    answer = () => 201;
    clock = new Date("2026-12-03T10:00:00Z");
    await service.processDueDeliveries();
    expect(deliveredTo(onlyA.id, "sent")).toEqual([]);
  });
});

describe("Datenmodell", () => {
  it("Hinweis: je Paar Ziel und Konto höchstens eine Zeile, damit die Auswahl kein Konto doppelt führt", async () => {
    const a = await account("A", "a");
    const hook = await target("Ziel", [a.id]);
    expect(() =>
      db.$client.run(
        `INSERT INTO webhook_accounts (webhook_id, account_id) VALUES ('${hook.id}', '${a.id}')`,
      ),
    ).toThrow(/UNIQUE|PRIMARY/i);
  });
});
