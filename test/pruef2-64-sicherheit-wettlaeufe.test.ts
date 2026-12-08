/**
 * Nachprüfung #64, Sicherheit: Wettläufe, die die Fixes zu S3 und H1 nicht abdecken. Ein Durchlauf der Zustellung
 * liest das Ziel einmal zu Beginn und prüft die Zustellung vor dem Entschlüsseln der Header; ein Ziel, das während
 * des Speicherns gelöscht wird, endet im Fremdschlüssel-Fehler. Nur Tests, kein Produktcode.
 */
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defineApiRecipe } from "../src/recipe/contract.ts";
import { type Db, openDb } from "../src/server/db/index.ts";
import { webhooks } from "../src/server/db/schema.ts";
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

let db: Db;
let dir: string;
let cleanup: () => Promise<void>;
let clock: Date;
let answer: () => number;
/** Zustellversuche, die beim Ziel ankamen */
let calls: string[];
/** Ist gesetzt, wartet der erste Versuch, bis release() gerufen wird */
let gate: Promise<void> | null;
let release: () => void;
let services: Service[];

beforeEach(async () => {
  const t = await testDir("pruef2-64-sicherheit");
  dir = t.dir;
  cleanup = t.cleanup;
  clock = new Date("2026-12-01T10:00:00Z");
  answer = () => 201;
  calls = [];
  gate = null;
  release = () => {};
  services = [];
  db = openDb(`${dir}/abgeholt.db`);
});

afterEach(async () => {
  release();
  for (const s of services) await s.idle();
  db.$client.close();
  await cleanup();
});

async function makeService(cipher?: Cipher) {
  const service = createService({
    db,
    dataDir: dir,
    recipes: new Map([["beispiel", { recipe, readme: null }]]),
    cipher: cipher ?? (await loadCipher(dir)),
    now: () => clock,
    fetch: (async (url: string) => {
      calls.push(String(url));
      if (gate && calls.length === 1) await gate;
      return new Response("{}", { status: answer() });
    }) as unknown as typeof fetch,
  });
  services.push(service);
  return service;
}

const account = (service: Service, name: string, token: string) =>
  service.createAccount({ recipeId: "beispiel", name, secrets: { token } });

describe("Ziel ändert sich während des Zustell-Durchlaufs", () => {
  it("ein Ziel, das während des Durchlaufs ausgeschaltet wird, bekommt keine weitere Rechnung, damit „Aus“ sofort gilt", async () => {
    const service = await makeService();
    const a = await account(service, "A", "a");
    const hook = await service.createWebhook({
      name: "Ziel",
      url: "https://ziel.example/upload",
      accounts: [a.id],
    });
    gate = new Promise<void>((r) => {
      release = r;
    });
    await service.startRun(a.id, { since: "2026-01-01" });
    await until(
      () => calls.length,
      (n) => n === 1,
    );
    // Der erste Versuch hängt; die Person schaltet das Ziel aus, etwa weil die Adresse nicht mehr stimmt
    await service.updateWebhook(hook.id, { enabled: false });
    release();
    await service.idle();
    // Der hängende Versuch lässt sich nicht zurückholen; die zweite Rechnung darf nicht mehr rausgehen
    expect(calls).toHaveLength(1);
  });

  it("eine geänderte Adresse gilt für den Rest des Durchlaufs, damit keine Rechnung mehr an die alte Adresse geht", async () => {
    const service = await makeService();
    const a = await account(service, "A", "a");
    const hook = await service.createWebhook({
      name: "Ziel",
      url: "https://alt.example/upload",
      accounts: [a.id],
    });
    gate = new Promise<void>((r) => {
      release = r;
    });
    await service.startRun(a.id, { since: "2026-01-01" });
    await until(
      () => calls.length,
      (n) => n === 1,
    );
    await service.updateWebhook(hook.id, { url: "https://neu.example/upload" });
    release();
    await service.idle();
    expect(calls.slice(1).filter((u) => u.includes("alt.example"))).toEqual([]);
  });
});

describe("Verwerfen während des Zustellversuchs", () => {
  it("eine Zustellung, die verworfen wird, während die Header des Ziels entschlüsselt werden, geht nicht raus, damit Verworfenes nicht doch zugestellt wird", async () => {
    const real = await loadCipher(dir);
    let armed = false;
    let headers: string | null = "";
    let service: Service;
    let b = "";
    let hookId = "";
    // Entschlüsseln ist asynchron: In dieser Lücke bestätigt eine zweite Anfrage das Abwählen des Kontos
    const racing: Cipher = {
      ...real,
      decrypt: async (ciphertext) => {
        if (armed && ciphertext === headers) {
          armed = false;
          await service.setWebhookAccount(hookId, b, { selected: false, discardOpen: true });
        }
        return real.decrypt(ciphertext);
      },
    };
    service = await makeService(racing);
    const a = await account(service, "A", "a");
    b = (await account(service, "B", "b")).id;
    const hook = await service.createWebhook({
      name: "Ziel",
      url: "https://ziel.example/upload",
      headers: { Authorization: "Bearer beispiel" },
      accounts: [a.id, b],
    });
    hookId = hook.id;
    headers = db.select().from(webhooks).where(eq(webhooks.id, hook.id)).get()!.headersCiphertext;
    // Das Ziel ist erst nicht erreichbar: die Rechnungen von B warten auf die Wiederholung
    answer = () => 500;
    await service.startRun(b, { since: "2026-01-01" });
    await service.idle();
    expect(service.listDeliveries({ webhookId: hook.id, status: "pending" })).toHaveLength(2);

    answer = () => 201;
    calls = [];
    clock = new Date("2026-12-02T10:00:00Z");
    armed = true;
    await service.processDueDeliveries();
    expect(service.listDeliveries({ webhookId: hook.id })).toEqual([]);
    expect(calls).toEqual([]);
  });
});

describe("Ziel verschwindet während des Speicherns", () => {
  it("ein Ziel, das gelöscht wird, während seine Änderung verschlüsselt wird, gibt 404 statt eines Datenbankfehlers, damit die Person eine verständliche Meldung sieht", async () => {
    const service = await makeService();
    const a = await account(service, "A", "a");
    const hook = await service.createWebhook({ name: "Ziel", url: "https://ziel.example/upload" });
    const real = await loadCipher(dir);
    // Während die Header verschlüsselt werden (await), löscht eine zweite Anfrage das Ziel
    const racing: Cipher = {
      ...real,
      encrypt: async (value) => {
        service.deleteWebhook(hook.id);
        return real.encrypt(value);
      },
    };
    const raced = await makeService(racing);
    await expect(
      raced.updateWebhook(hook.id, { headers: { X: "y" }, accounts: [a.id] }),
    ).rejects.toMatchObject({ status: 404, messageCode: "target_not_found" });
  });
});
