import { describe, expect, it } from "vitest";
import { defineApiRecipe, RecipeStepError } from "../src/recipe/contract.ts";
import { executeRecipe } from "../src/recipe/execute.ts";
import { openDb } from "../src/server/db/index.ts";
import { loadCipher } from "../src/server/secrets.ts";
import { createService } from "../src/server/service.ts";
import { testDir, until } from "./helpers.ts";

// Was Abgeholt selbst in einen Abruf schreibt, steht in der Sprache des Rezepts: deutsch unter -de,
// sonst englisch, wie die Schritte des Rezepts daneben (docs/mitwirken.md, „Language“)
const recipeFor = (id: string, invoices: { id: string; date: string }[]) =>
  defineApiRecipe({
    id,
    name: id,
    version: "1.0.0",
    secrets: [{ name: "token", label: "API token" }],
    listInvoices: async () => invoices,
    download: async () => ({ bytes: new TextEncoder().encode("%PDF-1.4") }),
  });

async function run(id: string, invoices: { id: string; date: string }[], token = "t") {
  const log: string[] = [];
  const result = await executeRecipe({
    recipe: recipeFor(id, invoices),
    secrets: token ? { token } : {},
    since: "2026-01-01",
    isKnown: () => false,
    onInvoice: async () => {},
    log: (line) => log.push(line),
  });
  return { result, log };
}

describe("Texte des Abrufs in der Sprache des Rezepts", () => {
  it("schreibt bei einem globalen Rezept englisch, mit Einzahl", async () => {
    const one = await run("beispiel", [{ id: "1", date: "2026-11-01" }]);
    expect(one.log).toContain("1 invoice found");
    const two = await run("beispiel", [
      { id: "1", date: "2026-11-01" },
      { id: "2", date: "2026-11-02" },
    ]);
    expect(two.log).toContain("2 invoices found");
  });

  it("schreibt bei einem Rezept mit -de deutsch, mit Einzahl", async () => {
    const one = await run("beispiel-de", [{ id: "1", date: "2026-11-01" }]);
    expect(one.log).toContain("1 Rechnung gefunden");
    const two = await run("beispiel-de", [
      { id: "1", date: "2026-11-01" },
      { id: "2", date: "2026-11-02" },
    ]);
    expect(two.log).toContain("2 Rechnungen gefunden");
  });

  it("nennt Schritt und Fehler der App in der Sprache des Rezepts", async () => {
    const en = await run("beispiel", [], "");
    expect(en.result.errors).toEqual([
      { step: "Check account", message: "Secret missing: API token" },
    ]);
    const de = await run("beispiel-de", [], "");
    expect(de.result.errors).toEqual([
      { step: "Konto prüfen", message: "Geheimnis fehlt: API token" },
    ]);
  });

  it("prüft Liste und Datum in der Sprache des Rezepts", async () => {
    const en = await run("beispiel", [{ id: "1", date: "01.11.2026" }]);
    expect(en.result.errors).toEqual([
      {
        step: "List invoices",
        message: "Date “01.11.2026” is not YYYY-MM-DD",
        invoiceId: "1",
      },
    ]);
    const de = await run("beispiel-de", [{ id: "1", date: "01.11.2026" }]);
    expect(de.result.errors[0]).toMatchObject({
      step: "Rechnungen auflisten",
      message: "Datum „01.11.2026“ ist nicht JJJJ-MM-TT",
    });
  });

  it("nennt in der Meldung eines Schritts Rezept, Fassung und Schritt ohne Sprache", () => {
    expect(new RecipeStepError("github", "1.0.0", "Open payment history", "Timeout").message).toBe(
      "github 1.0.0 › Open payment history: Timeout",
    );
  });
});

// Review #89: weitere eigene Fehler und Zeilen der App, die in einem Abruf stehen
describe("Texte des Abrufs in der Sprache des Rezepts (Review)", () => {
  it("meldet ein ungültiges TOTP-Geheimnis bei einem globalen Rezept englisch", async () => {
    const totpRecipe = defineApiRecipe({
      id: "beispiel",
      name: "beispiel",
      version: "1.0.0",
      listInvoices: async ({ step, totp }) => {
        await step("Enter code", () => totp());
        return [];
      },
      download: async () => ({ bytes: new TextEncoder().encode("%PDF-1.4") }),
    });
    const result = await executeRecipe({
      recipe: totpRecipe,
      secrets: {},
      credentials: { username: "", password: "", totpSecret: "kein base32!" },
      since: "2026-01-01",
      isKnown: () => false,
      onInvoice: async () => {},
    });
    expect(result.errors).toEqual([{ step: "Enter code", message: "TOTP secret is not Base32" }]);
  });

  it("schreibt einen Fehler des Postfachs bei einem globalen Rezept englisch ins Protokoll", async () => {
    const t = await testDir("mail-en");
    const db = openDb(`${t.dir}/abgeholt.db`);
    const mailRecipe = defineApiRecipe({
      id: "mailcode",
      name: "Mailcode",
      version: "1.0.0",
      async listInvoices({ mail, step }) {
        await step("Code from mail", () => mail.code({ from: "portal.example", label: "Code" }));
        return [];
      },
      download: async () => ({ bytes: new TextEncoder().encode("%PDF-1.4") }),
    });
    const svc = createService({
      db,
      dataDir: t.dir,
      recipes: new Map([["mailcode", { recipe: mailRecipe, readme: null }]]),
      cipher: await loadCipher(t.dir),
      mailSource: () => async () => {
        throw new Error("connection refused");
      },
    });
    await svc.saveMailSettings({
      host: "imap.example",
      port: 993,
      user: "me@example",
      password: "x",
    });
    const account = await svc.createAccount({ recipeId: "mailcode", name: "A" });
    const run = await svc.startRun(account.id);
    const waiting = await until(
      () => svc.getRun(run.id),
      (r) => r.status === "waiting",
    );
    svc.answerPrompt(run.id, { promptId: waiting.prompt!.id, code: "1" });
    await svc.idle();
    expect(svc.getRun(run.id).log).toContain("✉ Mailbox: connection refused");
    db.$client.close();
    await t.cleanup();
  });
});
