/**
 * Prüfung #64 (Prüfstufe 3): offene Zustellungen eines gelöschten Kontos an ein Ziel mit Auswahl. Das Konto fällt
 * aus der Auswahl (cascade), seine Rechnungen verlieren das Konto (set null), die wartenden Zustellungen bleiben aber
 * stehen. Sie zählen danach bei jeder Änderung der Auswahl mit, auch beim Anhaken und beim Abwählen eines Kontos,
 * das selbst nichts Offenes hat (Auftrag Punkt 7: Rückfrage nur, wenn es Zustellungen dieses Kontos gibt). Dass sie
 * überhaupt noch zugestellt werden, prüft pruef-64-sicherheit-zustellung.test.ts.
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
    return [{ id: `${secrets.token}-1`, date: "2026-11-02", total: 100, title: "November" }];
  },
  async download(_ctx, invoice) {
    return { bytes: pdf(invoice.id), filename: `${invoice.id}.pdf` };
  },
});

let service: Service;
let db: Db;
let cleanup: () => Promise<void>;
let answer: () => number;

beforeEach(async () => {
  const t = await testDir("pruef-64-geloescht");
  cleanup = t.cleanup;
  answer = () => 201;
  db = openDb(`${t.dir}/abgeholt.db`);
  service = createService({
    db,
    dataDir: t.dir,
    recipes: new Map([["beispiel", { recipe, readme: null }]]),
    cipher: await loadCipher(t.dir),
    now: () => new Date("2026-12-01T10:00:00Z"),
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

describe("Prüfung #64: gelöschtes Konto mit offenen Zustellungen", () => {
  it("ohne diese Regel fragt das Anhaken eines weiteren Kontos, ob offene Zustellungen verworfen werden sollen", async () => {
    const a = await account("A", "a");
    const b = await account("B", "b");
    const c = await account("C", "c");
    await account("D", "d");
    const hook = await target("AB", [a.id, b.id]);
    answer = () => 500; // bleibt wartend
    await fetchInvoices(a.id);
    service.deleteAccount(a.id);
    expect((await service.getWebhook(hook.id)).accounts).toEqual([b.id]);

    // Anhaken nimmt nichts weg: es darf keine Rückfrage zum Verwerfen geben
    await expect(
      service.setWebhookAccount(hook.id, c.id, { selected: true }),
    ).resolves.toMatchObject({ accounts: [b.id, c.id].sort() });
  });

  it("ohne diese Regel fragt das Abwählen eines Kontos ohne eigene offene Zustellungen nach Verwerfen, mit einer Anzahl, die nicht zu diesem Konto gehört", async () => {
    const a = await account("A", "a");
    const b = await account("B", "b");
    const c = await account("C", "c");
    const hook = await target("ABC", [a.id, b.id, c.id]);
    answer = () => 500; // bleibt wartend
    await fetchInvoices(a.id);
    service.deleteAccount(a.id); // Auswahl jetzt B und C, a-1 wartet weiter
    expect((await service.getWebhook(hook.id)).accounts).toEqual([b.id, c.id].sort());

    // C hat keine offene Zustellung an dieses Ziel (Auftrag Punkt 7: Rückfrage nur, wenn es welche dieses Kontos gibt)
    await expect(
      service.setWebhookAccount(hook.id, c.id, { selected: false }),
    ).resolves.toMatchObject({ accounts: [b.id] });
  });
});
