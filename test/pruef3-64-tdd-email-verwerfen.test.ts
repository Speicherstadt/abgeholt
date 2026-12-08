/**
 * Nachprüfung 3 zu #64 (TDD, Gegenprobe): Der Fix zu N2 (service/deliveries.ts, prepareAttempt vor stillDue) gilt auch
 * für E-Mail-Ziele: Dort liegt das await beim Lesen des SMTP-Zugangs (Entschlüsseln). Der vorhandene Test in
 * target-accounts-race.test.ts prüft nur Webhooks; wurde der SMTP-Zugang erst nach stillDue gelesen, blieb alles
 * grün. Absicherung: auf dem geprüften Stand grün.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defineApiRecipe } from "../src/recipe/contract.ts";
import { type Db, openDb } from "../src/server/db/index.ts";
import { type Cipher, loadCipher } from "../src/server/secrets.ts";
import { createService, type Service } from "../src/server/service.ts";
import type { OutgoingMail } from "../src/server/smtp.ts";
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

let db: Db;
let service: Service;
let cleanup: () => Promise<void>;
let clock: Date;

beforeEach(async () => {
  const t = await testDir("pruef3-64-tdd-email");
  cleanup = t.cleanup;
  clock = new Date("2026-12-01T10:00:00Z");
  db = openDb(`${t.dir}/abgeholt.db`);
});

afterEach(async () => {
  await service.idle();
  db.$client.close();
  await cleanup();
});

describe("Nachprüfung 3 #64: Verwerfen während des Lesens des SMTP-Zugangs", () => {
  it("Absicherung: eine Mail, deren Zustellung verworfen wird, während der SMTP-Zugang entschlüsselt wird, geht nicht raus, sonst wird Verworfenes per E-Mail doch zugestellt", async () => {
    const t = await testDir("pruef3-64-tdd-email-cipher");
    const real = await loadCipher(t.dir);
    await t.cleanup();
    let armed = false;
    let hookId = "";
    let b = "";
    let mailOk = false;
    const mails: OutgoingMail[] = [];
    // Entschlüsseln ist asynchron: In dieser Lücke bestätigt eine zweite Anfrage das Abwählen des Kontos
    const racing: Cipher = {
      ...real,
      decrypt: async (ciphertext) => {
        if (armed) {
          armed = false;
          await service.setWebhookAccount(hookId, b, { selected: false, discardOpen: true });
        }
        return real.decrypt(ciphertext);
      },
    };
    service = createService({
      db,
      dataDir: t.dir,
      recipes: new Map([["beispiel", { recipe, readme: null }]]),
      cipher: racing,
      now: () => clock,
      fetch: (async () => new Response("{}", { status: 201 })) as unknown as typeof fetch,
      sendMail: async (_settings, mail) => {
        mails.push(mail);
        return mailOk ? { ok: true } : { ok: false, code: 451, error: "451 Try again later" };
      },
    } as Parameters<typeof createService>[0]);
    await service.saveSmtpSettings({
      source: "own",
      host: "127.0.0.1",
      port: 2525,
      user: "abgeholt@example.org",
      password: "Pw-beispiel",
    });
    const a = await service.createAccount({
      recipeId: "beispiel",
      name: "A",
      secrets: { token: "a" },
    });
    b = (await service.createAccount({ recipeId: "beispiel", name: "B", secrets: { token: "b" } }))
      .id;
    const hook = await service.createWebhook({
      kind: "email",
      name: "Mail",
      to: "belege@kanzlei.example",
      subject: "Rechnung {{invoice_id}}",
      accounts: [a.id, b],
    });
    hookId = hook.id;
    // Der Mailserver nimmt erst nichts an: die Rechnungen von B warten auf die Wiederholung
    await service.startRun(b, { since: "2026-01-01" });
    await service.idle();
    await service.processDueDeliveries();
    expect(service.listDeliveries({ webhookId: hook.id, status: "pending" })).toHaveLength(2);

    mailOk = true;
    mails.length = 0;
    clock = new Date("2026-12-02T10:00:00Z");
    armed = true;
    await service.processDueDeliveries();
    expect(service.listDeliveries({ webhookId: hook.id })).toEqual([]);
    expect(mails).toEqual([]);
  });
});
