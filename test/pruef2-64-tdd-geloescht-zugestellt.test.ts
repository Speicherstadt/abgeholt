/**
 * Nachprüfung #64 (TDD, Gegenprobe): Beim Löschen eines Kontos verwirft der Server nur dessen wartende und gescheiterte
 * Zustellungen an Ziele ohne „alle Konten“ (service/target-accounts.ts, discardForDeletedAccount). Zugestellte bleiben
 * in der Liste wie beim Abwählen (Auftrag Punkt 7). Kein vorhandener Test wurde rot, wenn der Filter auf den Status
 * fehlte. Absicherung: auf dem geprüften Stand grün.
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

beforeEach(async () => {
  const t = await testDir("pruef2-64-tdd-zugestellt");
  cleanup = t.cleanup;
  db = openDb(`${t.dir}/abgeholt.db`);
  service = createService({
    db,
    dataDir: t.dir,
    recipes: new Map([["beispiel", { recipe, readme: null }]]),
    cipher: await loadCipher(t.dir),
    now: () => new Date("2026-12-01T10:00:00Z"),
    fetch: (async () => new Response("{}", { status: 201 })) as unknown as typeof fetch,
  });
});

afterEach(async () => {
  await service.idle();
  db.$client.close();
  await cleanup();
});

describe("Nachprüfung #64: Konto löschen", () => {
  it("Absicherung: zugestellte Rechnungen eines gelöschten Kontos bleiben bei einem Ziel mit Auswahl in der Liste, sonst verschwindet beim Löschen der Nachweis, was schon rausging", async () => {
    const a = await service.createAccount({
      recipeId: "beispiel",
      name: "A",
      secrets: { token: "a" },
    });
    await service.createAccount({ recipeId: "beispiel", name: "B", secrets: { token: "b" } });
    const hook = await service.createWebhook({
      name: "NurA",
      url: "https://nur-a.example/upload",
      accounts: [a.id],
    });
    await service.startRun(a.id, { since: "2026-01-01" });
    await service.idle();
    await service.processDueDeliveries();
    const sent = () =>
      service
        .listDeliveries({ webhookId: hook.id, status: "sent" })
        .map((d) => d.externalInvoiceId)
        .sort();
    expect(sent()).toEqual(["a-1", "a-2"]);

    service.deleteAccount(a.id);

    expect(sent()).toEqual(["a-1", "a-2"]);
  });
});
