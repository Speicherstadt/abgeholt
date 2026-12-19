/**
 * Rezept amazon-seller-central-de im echten Chromium gegen erfundene Seiten von Seller Central:
 * PDF-Zeilen, Beträge, Pagination, Login-Fälle und Download-Nutzlast. Alle Werte sind erfunden.
 */
import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import recipe from "../recipes/de/amazon-seller-central/recipe.ts";
import { LoginRequiredError, RecipeStepError } from "../src/recipe/contract.ts";
import {
  answer,
  ctxFor,
  fakePdf,
  openFake,
  openLoginRedirect,
  pagedTable,
  row,
  table,
} from "./amazon-seller-central-fake.ts";

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});

const invoicesHtml = table(
  [
    row({
      kind: "Merchant VAT Invoice",
      marketplace: "Amazon.de",
      fileType: "PDF",
      invoice: "DE-TEST-1001",
      endDate: "Mon Nov 30 23:00:00 UTC 2026",
    }),
    row({
      kind: "Merchant VAT Invoice",
      marketplace: "Amazon.de",
      fileType: "CSV",
      invoice: "DE-TEST-1001",
      endDate: "Mon Nov 30 23:00:00 UTC 2026",
    }),
    row({
      kind: "Merchant VAT Credit Note",
      marketplace: "Amazon.fr",
      fileType: "PDF",
      invoice: "DE-CN-TEST-1002",
      endDate: "Tue Sep 30 22:00:00 UTC 2025",
      filter: "AEU_SOA_B2B_CREDIT_NOTE",
      value: "urn:alx:ver:test-2",
    }),
    row({
      kind: "Merchant VAT Invoice",
      marketplace: "Amazon.de",
      fileType: "PDF",
      invoice: "DE-TEST-0999",
      endDate: "Thu Dec 31 23:00:00 UTC 2020",
    }),
  ].join(""),
);

const pdfRow = (invoice: string, endDate = "Mon Nov 30 23:00:00 UTC 2026") =>
  row({
    kind: "Merchant VAT Invoice",
    marketplace: "Amazon.de",
    fileType: "PDF",
    invoice,
    endDate,
  });

describe("Rezept amazon-seller-central-de im Browser", () => {
  it("liest nur PDF-Zeilen, filtert nach dem Stichtag und zeigt Beträge aus dem PDF", async () => {
    const { context, page } = await openFake(browser, invoicesHtml);
    try {
      const pdfs = new Map([
        ["DE-TEST-1001", await fakePdf("Gesamtsumme EUR 52.40 EUR 9.96 EUR 62.36")],
        ["DE-CN-TEST-1002", await fakePdf("Total -GBP 0.33 -GBP 0.06 -GBP 0.39")],
      ]);
      const { ctx } = ctxFor(page, context, () => {}, undefined, pdfs);
      const list = await recipe.listInvoices(ctx, { since: "2022-01-01" });
      expect(list.map((invoice) => invoice.id)).toEqual(["DE-TEST-1001", "DE-CN-TEST-1002"]);
      expect(list[0]).toMatchObject({
        id: "DE-TEST-1001",
        date: "2026-11-30",
        title: "Amazon Merchant VAT Invoice (Amazon.de)",
        total: 6236,
      });
      expect(list[0]!.currency).toBeUndefined();
      expect(list[1]).toMatchObject({
        id: "DE-CN-TEST-1002",
        date: "2025-09-30",
        title: "Amazon Merchant VAT Credit Note (Amazon.fr)",
        total: -39,
        currency: "GBP",
      });
    } finally {
      await context.close();
    }
  });

  it("lädt ein PDF mit derselben Nutzlast wie die Portalschaltfläche", async () => {
    const { context, page } = await openFake(browser, invoicesHtml);
    try {
      const { ctx, posts } = ctxFor(page, context);
      const [invoice] = await recipe.listInvoices(ctx, { since: "2022-01-01" });
      const file = await recipe.download(ctx, invoice!);
      expect(file.filename).toBe("amazon-seller-central-DE-TEST-1001.pdf");
      expect(new TextDecoder().decode(file.bytes)).toContain("%PDF-1.4");
      expect(posts).toHaveLength(3);
      expect(posts.at(-1)).toEqual({
        fileType: "PDF",
        vatInvoiceNumber: "DE-TEST-1001",
        endDate: "Mon%20Nov%2030%2023%3A00%3A00%20UTC%202026",
        payeeRegistrationNumber: "DE222222222",
        filterName: "AEU_TEST",
        documentVersionId: "urn%3Aalx%3Aver%3Atest-1",
      });
    } finally {
      await context.close();
    }
  });

  it("meldet eine abgelaufene Sitzung beim Anfordern als LoginRequiredError", async () => {
    const { context, page } = await openFake(browser, invoicesHtml);
    try {
      let calls = 0;
      const { ctx } = ctxFor(
        page,
        context,
        () => {},
        () => {
          calls += 1;
          return calls <= 2
            ? answer(
                200,
                "application/json",
                JSON.stringify({ url: "/documents/download/test/x.pdf" }),
              )
            : answer(200, "text/html", "<h1>Anmelden</h1>");
        },
      );
      const [invoice] = await recipe.listInvoices(ctx, { since: "2022-01-01" });
      const error = await recipe.download(ctx, invoice!).then(
        () => null,
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(RecipeStepError);
      expect((error as RecipeStepError).cause).toBeInstanceOf(LoginRequiredError);
    } finally {
      await context.close();
    }
  });

  it("meldet eine 401-Antwort beim PDF-Download als LoginRequiredError", async () => {
    const { context, page } = await openFake(browser, invoicesHtml);
    try {
      let calls = 0;
      const { ctx } = ctxFor(
        page,
        context,
        () => {},
        undefined,
        new Map(),
        () => {
          calls += 1;
          return calls <= 2
            ? answer(200, "application/pdf", "%PDF-1.4\n%%EOF\n")
            : answer(401, "text/html", "Anmelden");
        },
      );
      const [invoice] = await recipe.listInvoices(ctx, { since: "2022-01-01" });
      const error = await recipe.download(ctx, invoice!).then(
        () => null,
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(RecipeStepError);
      expect((error as RecipeStepError).cause).toBeInstanceOf(LoginRequiredError);
    } finally {
      await context.close();
    }
  });

  it("lässt den Betrag leer, wenn ein PDF mit HTTP 500 und HTML-Fehlerseite nicht abrufbar ist", async () => {
    const { context, page } = await openFake(browser, invoicesHtml);
    try {
      const { ctx } = ctxFor(
        page,
        context,
        () => {},
        undefined,
        new Map(),
        () => answer(500, "text/html", "<h1>Fehler</h1>"),
      );
      const list = await recipe.listInvoices(ctx, { since: "2022-01-01" });
      expect(list.map((invoice) => invoice.id)).toEqual(["DE-TEST-1001", "DE-CN-TEST-1002"]);
      expect(list[0]!.total).toBeUndefined();
      expect(list[1]!.total).toBeUndefined();
    } finally {
      await context.close();
    }
  });

  it("meldet eine Umleitung auf die Anmeldeseite beim Auflisten als LoginRequiredError", async () => {
    const { context, page } = await openLoginRedirect(browser);
    try {
      const { ctx } = ctxFor(page, context);
      const error = await recipe.listInvoices(ctx, { since: "2020-01-01" }).then(
        () => null,
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(RecipeStepError);
      expect((error as RecipeStepError).cause).toBeInstanceOf(LoginRequiredError);
    } finally {
      await context.close();
    }
  });

  it("erkennt die Anmeldung an der Steuerdokumente-Überschrift", async () => {
    const { context, page } = await openFake(browser, invoicesHtml);
    try {
      const { ctx } = ctxFor(page, context);
      expect(await recipe.isLoggedIn(ctx)).toBe(true);
    } finally {
      await context.close();
    }
  });

  it("meldet isLoggedIn auf der Anmeldeseite als nicht angemeldet", async () => {
    const { context, page } = await openLoginRedirect(browser);
    try {
      const { ctx } = ctxFor(page, context);
      expect(await recipe.isLoggedIn(ctx)).toBe(false);
    } finally {
      await context.close();
    }
  });

  it("klickt Weitere laden mehrfach und liest die nachgeladenen Zeilen", async () => {
    const html = pagedTable(pdfRow("REVIEW-1"), [pdfRow("REVIEW-2"), pdfRow("REVIEW-3")]);
    const { context, page } = await openFake(browser, html);
    try {
      const { ctx } = ctxFor(page, context);
      const list = await recipe.listInvoices(ctx, { since: "2020-01-01" });
      expect(list.map((invoice) => invoice.id)).toEqual(["REVIEW-1", "REVIEW-2", "REVIEW-3"]);
    } finally {
      await context.close();
    }
  });

  it("lädt alle Seiten, wenn der Knopf nach der 50. Ladung verschwindet", async () => {
    const more = Array.from({ length: 50 }, (_, i) => pdfRow(`REVIEW-${i + 2}`));
    const html = pagedTable(pdfRow("REVIEW-1"), more);
    const { context, page } = await openFake(browser, html);
    try {
      const { ctx } = ctxFor(page, context);
      const list = await recipe.listInvoices(ctx, { since: "2020-01-01" });
      expect(list).toHaveLength(51);
      expect(list[0]!.id).toBe("REVIEW-1");
      expect(list.at(-1)!.id).toBe("REVIEW-51");
    } finally {
      await context.close();
    }
  });

  it("lädt keine weitere Seite, wenn die älteste geladene Zeile vor dem Stichtag liegt", async () => {
    const html = pagedTable(pdfRow("REVIEW-1"), [
      pdfRow("REVIEW-2", "Thu Dec 31 23:00:00 UTC 2020"),
      pdfRow("REVIEW-3"),
    ]);
    const { context, page } = await openFake(browser, html);
    try {
      const { ctx } = ctxFor(page, context);
      const list = await recipe.listInvoices(ctx, { since: "2025-01-01" });
      expect(list.map((invoice) => invoice.id)).toEqual(["REVIEW-1"]);
    } finally {
      await context.close();
    }
  });

  it("liefert eine ausdrücklich leere Liste als leer", async () => {
    const { context, page } = await openFake(
      browser,
      "<!doctype html><h1>Steuerdokumente</h1><p>Sie haben derzeit keine Händlergebührenrechnungen in unserem System.</p>",
    );
    try {
      const { ctx } = ctxFor(page, context);
      expect(await recipe.listInvoices(ctx, { since: "2020-01-01" })).toEqual([]);
    } finally {
      await context.close();
    }
  });

  it("meldet eine fehlende Rechnungsliste als Fehler", async () => {
    const { context, page } = await openFake(
      browser,
      "<!doctype html><h1>Steuerdokumente</h1><p>Anderer Inhalt.</p>",
    );
    try {
      const { ctx } = ctxFor(page, context);
      await expect(recipe.listInvoices(ctx, { since: "2020-01-01" })).rejects.toThrow(
        /Rechnungsliste nicht gefunden/,
      );
    } finally {
      await context.close();
    }
  });

  it("meldet eine Rechnung ohne Nummer als Fehler", async () => {
    const broken = table(
      row({
        kind: "Merchant VAT Invoice",
        marketplace: "Amazon.de",
        fileType: "PDF",
        invoice: "",
        endDate: "Mon Nov 30 23:00:00 UTC 2026",
      }),
    );
    const { context, page } = await openFake(browser, broken);
    try {
      const { ctx } = ctxFor(page, context);
      await expect(recipe.listInvoices(ctx, { since: "2020-01-01" })).rejects.toThrow(
        /Rechnung ohne Nummer/,
      );
    } finally {
      await context.close();
    }
  });

  it("meldet ein unlesbares Rechnungsdatum als Fehler", async () => {
    const broken = table(
      row({
        kind: "Merchant VAT Invoice",
        marketplace: "Amazon.de",
        fileType: "PDF",
        invoice: "DE-TEST-1003",
        endDate: "irgendwann",
      }),
    );
    const { context, page } = await openFake(browser, broken);
    try {
      const { ctx } = ctxFor(page, context);
      await expect(recipe.listInvoices(ctx, { since: "2020-01-01" })).rejects.toThrow(
        /Datum nicht lesbar/,
      );
    } finally {
      await context.close();
    }
  });
});
