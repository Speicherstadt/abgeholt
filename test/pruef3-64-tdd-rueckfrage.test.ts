/**
 * Nachprüfung 3 zu #64 (TDD, Gegenprobe): Die Rückfrage nennt, wie viele der wegfallenden Zustellungen von Rechnungen
 * ohne Konto sind (service/target-accounts.ts, saveSelection, withoutAccount). Gezählt werden darf nur, was genau diese
 * Änderung an diesem Ziel wegnimmt. Fehlte die Einschränkung auf die wegfallenden Zustellungen, blieben alle
 * vorhandenen Tests grün, weil sie nur ein Ziel haben. Absicherung: auf dem geprüften Stand grün.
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
let answer: (url: string) => number;

beforeEach(async () => {
  const t = await testDir("pruef3-64-tdd-rueckfrage");
  cleanup = t.cleanup;
  answer = () => 201;
  db = openDb(`${t.dir}/abgeholt.db`);
  service = createService({
    db,
    dataDir: t.dir,
    recipes: new Map([["beispiel", { recipe, readme: null }]]),
    cipher: await loadCipher(t.dir),
    now: () => new Date("2026-12-01T10:00:00Z"),
    fetch: (async (url: string) =>
      new Response("{}", { status: answer(String(url)) })) as unknown as typeof fetch,
  });
});

afterEach(async () => {
  await service.idle();
  db.$client.close();
  await cleanup();
});

const account = (name: string, token: string) =>
  service.createAccount({ recipeId: "beispiel", name, secrets: { token } });

describe("Nachprüfung 3 #64: Rückfrage nennt Rechnungen ohne Konto", () => {
  it("Absicherung: die Zahl der Rechnungen ohne Konto in der Rückfrage zählt nur die wegfallenden Zustellungen dieses Ziels, sonst nennt sie mehr, als verworfen wird", async () => {
    const a = await account("A", "a");
    const b = await account("B", "b");
    const c = await account("C", "c");
    const hook = await service.createWebhook({ name: "Ziel", url: "https://ziel.example/upload" });
    const other = await service.createWebhook({
      name: "Anderes",
      url: "https://anderes.example/upload",
    });
    // Ziel und Anderes sind nicht erreichbar: die Rechnungen von A warten bei beiden
    answer = () => 500;
    await service.startRun(a.id, { since: "2026-01-01" });
    await service.idle();
    // Die Rechnungen von C kommen bei Ziel an, bei Anderem nicht
    answer = (url) => (url.includes("ziel.example") ? 201 : 500);
    await service.startRun(c.id, { since: "2026-01-01" });
    await service.idle();
    service.deleteAccount(a.id);
    service.deleteAccount(c.id);
    // Bei Ziel warten 2 Zustellungen ohne Konto (a-1, a-2), 2 ohne Konto sind zugestellt (c-1, c-2);
    // bei Anderem warten 4 ohne Konto
    expect(service.listDeliveries({ webhookId: other.id, status: "pending" })).toHaveLength(4);
    await expect(service.updateWebhook(hook.id, { accounts: [b.id] })).rejects.toMatchObject({
      status: 409,
      params: { count: 2, withoutAccount: 2 },
    });
  });
});
