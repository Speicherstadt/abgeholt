/** Abrufe haben eine Gesamtfrist und werden beim Beenden abgebrochen, auch wenn das Rezept nicht zurückkommt */
import type { Browser } from "playwright";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineApiRecipe, defineBrowserRecipe, type Recipe } from "../src/recipe/contract.ts";
import { findBrowser } from "../src/recipe/find-browser.ts";
import type { ServiceOptions } from "../src/server/service.ts";
import { until } from "./helpers.ts";
import { runService } from "./run-helpers.ts";

let cleanup: () => Promise<void>;
afterEach(() => cleanup());

const never = () => new Promise<never>(() => {});

/** `steps` läuft als Liste der Rechnungen */
const listing = (list: Parameters<typeof defineApiRecipe>[0]["listInvoices"]) =>
  defineApiRecipe({
    id: "beispiel",
    name: "Beispiel",
    version: "1.0.0",
    listInvoices: list,
    async download() {
      return never();
    },
  });

async function start(recipe: Recipe, options: Partial<ServiceOptions> = {}) {
  const notes: string[] = [];
  const s = await runService(recipe, { notify: (_title, text) => notes.push(text), ...options });
  cleanup = s.cleanup;
  const account = await s.service.createAccount({ recipeId: recipe.id, name: "Privat" });
  const run = await s.service.startRun(account.id);
  return { ...s, account, notes, get: () => s.service.getRun(run.id) };
}

/**
 * Wie `start`, aber die Gesamtfrist läuft erst mit `expire()` ab: Es ruft auf, was der Abruf dafür an setTimeout
 * gegeben hat. So hängt ein Test nicht davon ab, wie lange etwa der Browser zum Starten oder das Speichern braucht.
 */
async function startWithManualDeadline(recipe: Recipe, options: Partial<ServiceOptions> = {}) {
  const runTimeoutMs = 3_456_789; // an diesem Wert ist der Timer der Frist zu erkennen
  const timers = vi.spyOn(globalThis, "setTimeout");
  try {
    const s = await start(recipe, { ...options, runTimeoutMs });
    const deadline = timers.mock.calls.find(([, ms]) => ms === runTimeoutMs);
    if (!deadline) throw new Error("Der Abruf hat keine Gesamtfrist gestellt");
    return { ...s, expire: () => deadline[0]() };
  } finally {
    timers.mockRestore();
  }
}

describe("Gesamtfrist", () => {
  it("beendet ein Rezept, das nicht zurückkommt", async () => {
    const s = await start(
      listing(({ step }) => step("Warten", never)),
      { runTimeoutMs: 100 },
    );
    await s.service.idle();
    expect(s.get()).toMatchObject({
      status: "failed",
      errors: [{ step: "Warten", messageCode: "run_timeout" }],
    });
  });

  it("bricht auch eine offene Anfrage eines API-Rezepts ab", async () => {
    const signals: AbortSignal[] = [];
    const s = await start(
      listing(async ({ fetch }) => {
        await fetch("https://portal.example/");
        return [];
      }),
      {
        runTimeoutMs: 100,
        fetch: ((_url: string, init: RequestInit) => {
          signals.push(init.signal!);
          return never();
        }) as unknown as typeof fetch,
      },
    );
    await s.service.idle();
    expect(signals[0]?.aborted).toBe(true);
    expect(s.get().status).toBe("failed");
  });

  it("behält, was vor dem Abbruch geladen wurde, und lädt danach nichts mehr", async () => {
    const tried: string[] = [];
    const hanging = Promise.withResolvers<void>();
    const recipe = defineApiRecipe({
      id: "beispiel",
      name: "Beispiel",
      version: "1.0.0",
      async listInvoices() {
        return ["a", "b", "c"].map((id) => ({ id, date: "2026-12-01" }));
      },
      async download(_ctx, invoice) {
        tried.push(invoice.id);
        if (invoice.id !== "a") {
          hanging.resolve();
          return never();
        }
        return { bytes: new TextEncoder().encode("%PDF-1.4\n%%EOF\n") };
      },
    });
    const s = await startWithManualDeadline(recipe, {
      now: () => new Date("2026-12-02T10:00:00Z"),
    });
    await Promise.race([hanging.promise, s.service.idle()]);
    s.expire();
    await s.service.idle();
    expect(s.get()).toMatchObject({ status: "failed", found: 3, downloaded: 1 });
    expect(tried).toEqual(["a", "b"]);
  });

  it.skipIf(!findBrowser())("schließt den Browser eines hängenden Browser-Rezepts", async () => {
    const hanging = Promise.withResolvers<Browser | null>();
    const recipe = defineBrowserRecipe({
      id: "beispiel",
      name: "Beispiel",
      version: "1.0.0",
      loginUrl: "https://portal.example/",
      async isLoggedIn({ page, context }) {
        hanging.resolve(context.browser());
        await page.waitForSelector("#nie", { timeout: 0 });
        return true;
      },
      async listInvoices() {
        return [];
      },
      async download() {
        return never();
      },
    });
    const s = await startWithManualDeadline(recipe, {
      browser: { executablePath: findBrowser() ?? undefined },
    });
    // Die Frist läuft erst ab, wenn das Rezept hängt; endet der Abruf vorher, gibt es keinen Browser
    const browser = await Promise.race([hanging.promise, s.service.idle()]);
    expect(browser?.isConnected()).toBe(true);
    s.expire();
    await s.service.idle();
    expect(s.get()).toMatchObject({ status: "failed", errors: [{ messageCode: "run_timeout" }] });
    expect(browser?.isConnected()).toBe(false);
  });
});

describe("Beenden der App", () => {
  it("bricht einen Abruf ab, der auf einen Code wartet, ohne Meldung am Desktop", async () => {
    const s = await start(
      listing(async ({ step, ask }) => {
        await step("Code", () => ask.code("SMS-Code"));
        return [];
      }),
    );
    await until(s.get, (r) => r.status === "waiting");
    s.notes.length = 0;
    await s.service.shutdownRuns();
    expect(s.get()).toMatchObject({
      status: "failed",
      prompt: null,
      errors: [{ step: "Code", messageCode: "run_interrupted" }],
    });
    expect(s.notes).toEqual([]);
  });

  it("startet bei „Alle abrufen“ keine weiteren Konten", async () => {
    const s = await runService(listing(never));
    cleanup = s.cleanup;
    for (const name of ["A", "B"]) await s.service.createAccount({ recipeId: "beispiel", name });
    s.service.startAllRuns();
    await until(
      () => s.service.listRuns(),
      (r) => r.length === 1,
    );
    await s.service.shutdownRuns();
    expect(s.service.listRuns().map((r) => r.status)).toEqual(["failed"]);
  });

  it("fragt nach dem Abbruch nicht mehr nach einem Code", async () => {
    const asked: string[] = [];
    const s = await start(
      listing(async ({ ask }) => {
        await new Promise((r) => setTimeout(r, 200));
        await ask.code("spät").catch((e: Error) => asked.push(e.message));
        return [];
      }),
      { runTimeoutMs: 50 },
    );
    await s.service.idle();
    await until(
      () => asked.length,
      (n) => n === 1,
    );
    expect(s.get()).toMatchObject({ status: "failed", prompt: null });
  });
});
