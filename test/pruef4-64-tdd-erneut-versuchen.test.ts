/**
 * Nachprüfung 4 zu #64 (TDD, Gegenprobe): retryDelivery liest die Zustellung nach dem Durchlauf über Ziel und Rechnung
 * neu (service/deliveries.ts). Fehlte die Einschränkung auf das Ziel, blieben alle vorhandenen Tests grün, weil sie
 * nur ein Ziel je Rechnung haben; zurück käme dann die neueste Zustellung derselben Rechnung an irgendein Ziel.
 * Absicherung: auf dem geprüften Stand grün.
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
  async listInvoices() {
    return [];
  },
  async download(_ctx, invoice) {
    return { bytes: pdf(invoice.id), filename: `${invoice.id}.pdf` };
  },
});

let service: Service;
let db: Db;
let dir: string;
let cleanup: () => Promise<void>;

beforeEach(async () => {
  const t = await testDir("pruef4-64-tdd-erneut-versuchen");
  dir = t.dir;
  cleanup = t.cleanup;
  db = openDb(`${dir}/abgeholt.db`);
  service = createService({
    db,
    dataDir: dir,
    recipes: new Map([["beispiel", { recipe, readme: null }]]),
    cipher: await loadCipher(dir),
    now: () => new Date("2026-12-01T10:00:00Z"),
    fetch: (async () => new Response("{}", { status: 201 })) as unknown as typeof fetch,
  });
});

afterEach(async () => {
  await service.idle();
  db.$client.close();
  await cleanup();
});

describe("Nachprüfung 4 #64: Erneut versuchen bei einer Rechnung an zwei Ziele", () => {
  it("Absicherung: „Erneut versuchen“ antwortet mit der Zustellung an genau dieses Ziel, nicht mit der neueren derselben Rechnung an ein anderes Ziel", async () => {
    const first = await service.createWebhook({
      name: "Erstes",
      url: "https://eins.example/upload",
    });
    const second = await service.createWebhook({
      name: "Zweites",
      url: "https://zwei.example/upload",
    });
    await Bun.write(`${dir}/x.pdf`, pdf("x"));
    const sql = db.$client;
    sql.run(
      `INSERT INTO invoices (id, recipe_id, invoice_id, date, kind, path, sha256, size) VALUES ('inv', 'beispiel', 'x-1', '2026-11-01', 'pdf', 'x.pdf', 'h', 1)`,
    );
    // Die Zustellung an das erste Ziel ist gescheitert und älter als die an das zweite
    sql.run(
      `INSERT INTO deliveries (id, webhook_id, invoice_id, status, created_at) VALUES ('alt', '${first.id}', 'inv', 'failed', '2026-11-01T00:00:00.000Z')`,
    );
    sql.run(
      `INSERT INTO deliveries (id, webhook_id, invoice_id, status, created_at) VALUES ('neu', '${second.id}', 'inv', 'sent', '2026-11-02T00:00:00.000Z')`,
    );
    await expect(service.retryDelivery("alt")).resolves.toMatchObject({
      id: "alt",
      webhookId: first.id,
      status: "sent",
    });
  });
});
