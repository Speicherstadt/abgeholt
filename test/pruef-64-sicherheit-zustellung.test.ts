/**
 * Sicherheitsprüfung #64 (Konten je Ziel): Angriffstests gegen die Zustellung. Abgewählte Konten dürfen nach der
 * bestätigten Rückfrage nichts mehr an das Ziel schicken, auch wenn der Zustell-Durchlauf schon läuft; ein Ziel,
 * dessen ausgewählte Konten alle gelöscht sind, bekommt nichts mehr (Prüfkriterium 5).
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defineApiRecipe } from "../src/recipe/contract.ts";
import { type Db, openDb } from "../src/server/db/index.ts";
import { type Cipher, loadCipher } from "../src/server/secrets.ts";
import { createService, type Service } from "../src/server/service.ts";
import { testDir, until } from "./helpers.ts";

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
let options: Parameters<typeof createService>[0];
/** Zustellversuche, die beim Ziel ankamen (URL je Aufruf) */
let calls: string[];
let answer: () => number;
/** Ist gesetzt, wartet der erste Versuch, bis release() gerufen wird */
let gate: Promise<void> | null;
let release: () => void;

beforeEach(async () => {
  const t = await testDir("pruef-64-sicherheit");
  cleanup = t.cleanup;
  calls = [];
  answer = () => 201;
  gate = null;
  release = () => {};
  db = openDb(`${t.dir}/abgeholt.db`);
  options = {
    db,
    dataDir: t.dir,
    recipes: new Map([["beispiel", { recipe, readme: null }]]),
    cipher: await loadCipher(t.dir),
    now: () => new Date("2026-12-01T10:00:00Z"),
    fetch: (async (url: string) => {
      calls.push(String(url));
      if (gate && calls.length === 1) await gate;
      return new Response("{}", { status: answer() });
    }) as unknown as typeof fetch,
  };
  service = createService(options);
});

afterEach(async () => {
  release();
  await service.idle();
  db.$client.close();
  await cleanup();
});

async function account(name: string, token: string) {
  return service.createAccount({ recipeId: "beispiel", name, secrets: { token } });
}

describe("Sicherheit #64: Zustellung nach dem Abwählen", () => {
  it("ein bestätigt abgewähltes Konto schickt keine weitere Rechnung an das Ziel, auch wenn der Zustell-Durchlauf schon läuft", async () => {
    const a = await account("A", "a");
    const b = await account("B", "b");
    const hook = await service.createWebhook({
      name: "Ziel",
      url: "https://ziel.example/upload",
      accounts: [a.id, b.id],
    });
    // Das Ziel ist langsam: der erste Versuch hängt, der zweite steht schon im Durchlauf
    gate = new Promise<void>((r) => {
      release = r;
    });
    await service.startRun(b.id, { since: "2026-01-01" });
    await until(
      () => calls.length,
      (n) => n === 1,
    );
    // Die Person sieht zwei wartende Rechnungen von B und wählt B mit Bestätigung ab
    await expect(
      service.setWebhookAccount(hook.id, b.id, { selected: false }),
    ).rejects.toMatchObject({ status: 409, params: { count: 2 } });
    await service.setWebhookAccount(hook.id, b.id, { selected: false, discardOpen: true });
    expect(service.listDeliveries({ webhookId: hook.id })).toEqual([]);
    release();
    await service.idle();
    // Der hängende Versuch lässt sich nicht zurückholen; der zweite, verworfene darf aber nicht mehr rausgehen
    expect(calls).toHaveLength(1);
  });
});

describe("Sicherheit #64: gelöschte Konten", () => {
  it("sind alle ausgewählten Konten eines Ziels gelöscht, bekommt es nichts mehr, auch nicht ihre wartenden Rechnungen", async () => {
    const a = await account("A", "a");
    const hook = await service.createWebhook({
      name: "NurA",
      url: "https://nur-a.example/upload",
      accounts: [a.id],
    });
    answer = () => 500; // Ziel gerade nicht erreichbar: Zustellungen bleiben wartend
    await service.startRun(a.id, { since: "2026-01-01" });
    await service.idle();
    expect(service.listDeliveries({ webhookId: hook.id, status: "pending" })).toHaveLength(2);
    service.deleteAccount(a.id);
    expect((await service.getWebhook(hook.id)).accounts).toEqual([]); // „Kein Konto ausgewählt“
    // Das Ziel ist wieder erreichbar; Wiederholung (auch von Hand) läuft
    answer = () => 201;
    calls = [];
    for (const d of service.listDeliveries({ webhookId: hook.id }))
      await service.retryDelivery(d.id).catch(() => undefined);
    await service.idle();
    expect(calls).toHaveLength(0);
  });
});

describe("Sicherheit #64: Konto verschwindet während des Anlegens", () => {
  it("ein Konto, das zwischen Prüfung und Speichern gelöscht wird, gibt 400 statt eines Datenbankfehlers", async () => {
    const a = await account("A", "a");
    const real = options.cipher;
    // Während der Header verschlüsselt werden (await), löscht eine zweite Anfrage das Konto
    const racing: Cipher = {
      ...real,
      encrypt: async (value) => {
        service.deleteAccount(a.id);
        return real.encrypt(value);
      },
    };
    const raced = createService({ ...options, cipher: racing });
    await expect(
      raced.createWebhook({ name: "Ziel", url: "https://ziel.example/upload", accounts: [a.id] }),
    ).rejects.toMatchObject({ status: 400, messageCode: "target_account_unknown" });
    expect(await service.listWebhooks()).toEqual([]);
  });
});
