/**
 * Startdatum am Konto (#82): der erste Abruf beginnt dort, auch über den Zeitplan und nach einem gescheiterten
 * Versuch; spätere Abrufe gehen nie davor zurück; ein ausdrückliches `since` gilt unverändert; Konten ohne
 * Startdatum holen wie bisher ein Jahr. API-Rezept im Speicher, ohne Browser.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defineApiRecipe } from "../src/recipe/contract.ts";
import { openDb } from "../src/server/db/index.ts";
import { loadCipher } from "../src/server/secrets.ts";
import { createService, type Service } from "../src/server/service.ts";
import { testDir } from "./helpers.ts";

const pdf = (text: string) => new TextEncoder().encode(`%PDF-1.4\n% ${text}\n%%EOF\n`);

/** Was das Portal gerade zeigt, neueste zuerst; ein Test kann eine Rechnung dazulegen */
let portal: { id: string; date: string }[] = [];

const recipe = defineApiRecipe({
  id: "beispiel",
  name: "Beispiel",
  version: "1.0.0",
  secrets: [{ name: "token", label: "API-Token" }],
  async listInvoices({ secrets, step }) {
    return step("Rechnungen abfragen", () => {
      if (secrets.token !== "t") throw new Error("HTTP 401");
      return portal;
    });
  },
  async download({ step }, invoice) {
    return step("PDF herunterladen", () => ({ bytes: pdf(invoice.id) }));
  },
});

describe("Startdatum am Konto", () => {
  let service: Service;
  let cleanup: () => Promise<void>;
  let close: () => void;
  let now: Date;
  let sent: string[];

  beforeEach(async () => {
    const t = await testDir("start-date");
    cleanup = t.cleanup;
    sent = [];
    now = new Date("2026-12-01T10:00:00Z");
    portal = [
      { id: "R-4", date: "2026-11-20" },
      { id: "R-3", date: "2026-11-02" },
      { id: "R-2", date: "2025-06-02" },
      { id: "R-1", date: "2024-09-02" },
    ];
    const db = openDb(`${t.dir}/abgeholt.db`);
    close = () => db.$client.close();
    service = createService({
      db,
      dataDir: t.dir,
      recipes: new Map([["beispiel", { recipe, readme: null }]]),
      cipher: await loadCipher(t.dir),
      now: () => now,
      fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const form = await new Request(input, init).formData();
        sent.push(String(form.get("invoice")));
        return new Response("{}", { status: 201 });
      }) as typeof fetch,
    });
    await service.createWebhook({
      name: "Ziel",
      url: "https://ziel.example/upload",
      params: { invoice: "{{invoice_id}}" },
    });
  });

  afterEach(async () => {
    await service.idle();
    close();
    await cleanup();
  });

  async function runAndWait(accountId: string, since?: string) {
    const run = await service.startRun(accountId, since ? { since } : {});
    await service.idle();
    return service.getRun(run.id);
  }

  const create = (startDate?: string, token = "t") =>
    service.createAccount({
      recipeId: "beispiel",
      name: "Privat",
      secrets: { token },
      ...(startDate ? { startDate } : {}),
    });

  const stored = () =>
    service
      .listInvoices({})
      .data.map((i) => i.invoiceId)
      .sort();

  it("nur neue ab heute: auch der zweite Abruf speichert und versendet nichts von davor", async () => {
    const account = await create("2026-12-01");
    expect(account.startDate).toBe("2026-12-01");

    const first = await runAndWait(account.id);
    expect(first).toMatchObject({ status: "ok", since: "2026-12-01", downloaded: 0, skipped: 4 });

    // 31 Tage vor dem ersten Abruf wäre der 31.10., R-4 und R-3 lägen darin
    now = new Date("2026-12-10T10:00:00Z");
    portal = [{ id: "R-5", date: "2026-12-05" }, ...portal];
    const second = await runAndWait(account.id);
    expect(second).toMatchObject({ status: "ok", since: "2026-12-01", downloaded: 1 });
    await service.idle();
    expect(stored()).toEqual(["R-5"]);
    expect(sent).toEqual(["R-5"]);
  });

  it("ab Datum: der erste Abruf geht bis zum Startdatum zurück, auch weiter als ein Jahr", async () => {
    const account = await create("2024-08-01");
    expect((await runAndWait(account.id)).since).toBe("2024-08-01");
    expect(stored()).toEqual(["R-1", "R-2", "R-3", "R-4"]);
  });

  it("nach einem gescheiterten ersten Versuch beginnt der nächste wieder beim Startdatum", async () => {
    const account = await create("2026-11-10", "falsch");
    expect(await runAndWait(account.id)).toMatchObject({ status: "failed", since: "2026-11-10" });

    now = new Date("2027-01-20T10:00:00Z");
    await service.updateAccount(account.id, { secrets: { token: "t" } });
    expect(await runAndWait(account.id)).toMatchObject({ status: "ok", since: "2026-11-10" });
    expect(stored()).toEqual(["R-4"]);
  });

  it("über den Zeitplan beginnt der erste Abruf beim Startdatum", async () => {
    const account = await create("2026-11-10");
    await service.saveSchedule({ enabled: true, time: "00:00" });
    expect(await service.runScheduleIfDue()).toBe(true);
    await service.idle();
    expect(service.listRuns({ accountId: account.id })).toMatchObject([
      { status: "ok", since: "2026-11-10" },
    ]);
  });

  it("spätere Abrufe gehen 31 Tage zurück, solange das nach dem Startdatum liegt", async () => {
    const account = await create("2026-06-01");
    await runAndWait(account.id);
    now = new Date("2027-03-15T10:00:00Z");
    // letzter erfolgreicher Abruf am 01.12.2026, 31 Tage davor
    expect((await runAndWait(account.id)).since).toBe("2026-10-31");
  });

  it("ein ausdrückliches since gilt auch vor dem Startdatum", async () => {
    const account = await create("2026-12-01");
    const run = await runAndWait(account.id, "2025-01-01");
    expect(run).toMatchObject({ status: "ok", since: "2025-01-01", downloaded: 3 });
    expect(stored()).toEqual(["R-2", "R-3", "R-4"]);
  });

  it("ohne Startdatum wie bisher: erst ein Jahr, danach 31 Tage zurück", async () => {
    const account = await create();
    expect(account.startDate).toBeNull();
    expect((await runAndWait(account.id)).since).toBe("2025-12-01");
    now = new Date("2027-01-15T10:00:00Z");
    expect((await runAndWait(account.id)).since).toBe("2026-10-31");
  });

  it("das Startdatum bleibt beim Bearbeiten des Kontos unverändert", async () => {
    const account = await create("2026-11-10");
    // Die API lässt startDate beim Ändern nicht zu (AccountUpdate ist strict, api.test.ts)
    const updated = await service.updateAccount(account.id, { name: "Neu" });
    expect(updated.startDate).toBe("2026-11-10");
  });
});
