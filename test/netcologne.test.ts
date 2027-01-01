/**
 * Rezept netcologne-de im echten Chromium gegen eine erfundene MeineKundenwelt. Alle Werte sind erfunden.
 */
import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import recipe from "../recipes/de/netcologne/recipe.ts";
import type { InvoiceRef } from "../src/recipe/contract.ts";
import { baseContext, browserContext } from "../src/recipe/execute.ts";

const HOST = "meinekundenwelt.netcologne.de";
// Länger als ein Block (8192 Bytes), den die Seite am Stück übergibt
const PDF = `%PDF-1.4 ${"erfunden ".repeat(2000)}`;
const TOKEN = `x.${btoa(JSON.stringify({ exp: 4102444800 }))}.y`;

const entry = (patch: object = {}) => ({
  invoiceCategory: "landline",
  amount: "1.234,56 €",
  invoice: { pdf: "beispiel" },
  ...patch,
});

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});

/** Holt Liste und erstes PDF; `sent` sammelt, wohin das Token ging */
async function fetchAll(invoices: object[]) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const sent: string[] = [];
  await context.route(/^https?:/, (route) => {
    const { host, pathname } = new URL(route.request().url());
    if (route.request().headers().authorization) sent.push(host);
    if (pathname.endsWith("/meta/range"))
      return route.fulfill({ json: { fromYear: 2025, toYear: 2026 } });
    if (pathname.endsWith("/meta/list"))
      return route.fulfill({ json: [{ date: "2026-11-05", invoices }] });
    if (pathname.includes("/file/")) return route.fulfill({ body: PDF });
    return route.fulfill({
      contentType: "text/html",
      body: `<script>localStorage.setItem("id_token", "${TOKEN}")</script>`,
    });
  });
  try {
    const ctx = browserContext(baseContext(recipe, { secrets: {} }), page, context);
    const found: InvoiceRef[] = await recipe.listInvoices(ctx, { since: "2026-01-01" });
    const file = found[0] ? await recipe.download(ctx, found[0]) : null;
    return { found, file, sent };
  } finally {
    await context.close();
  }
}

describe("Rezept netcologne-de", () => {
  it("liest Betrag und Gutschrift, lädt das PDF und schickt das Token nur an MeineKundenwelt", async () => {
    const { found, file, sent } = await fetchAll([entry(), entry({ amount: "-5,00 €" })]);
    expect(found.map((i) => [i.id, i.total])).toEqual([
      ["2026-11-05-landline", 123456],
      ["2026-11-05-landline-2", -500],
    ]);
    expect(new TextDecoder().decode(file?.bytes)).toBe(PDF);
    expect(new Set(sent)).toEqual(new Set([HOST]));
  });

  it.each([
    ["ohne Kategorie", { invoiceCategory: undefined }],
    ["ohne Betrag", { amount: undefined }],
    ["ohne PDF", { invoice: {} }],
  ])("ist ein Fehler bei einem Eintrag %s, mit Name des Schritts", async (_, patch) => {
    await expect(fetchAll([entry(patch)])).rejects.toThrow("› Rechnungen prüfen:");
  });
});
