/**
 * Rezept xentra-de im echten Chromium, ohne Portal: Die Abrechnung ist eine erfundene Seite, die ihre Liste wie
 * Xentra beim Öffnen des Reiters „Rechnungen“ über `chargebee-invoices` lädt. Alle Werte sind erfunden.
 */
import { type Browser, type BrowserContext, chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import recipe, { openBilling } from "../recipes/de/xentra/recipe.ts";
import type { BrowserContextForRecipe } from "../src/recipe/contract.ts";
import { baseContext, browserContext } from "../src/recipe/execute.ts";

const GUEST = "Erika Beispielgast";

function entry(id: string, date: string, total: number, status = "paid") {
  return {
    id,
    date,
    total,
    currency: "EUR",
    status,
    line_items: [{ description: `Provision Buchung ${GUEST}`, amount: total }],
  };
}

const LIST = {
  success: true,
  subscriptionInvoices: [
    // 23:30 UTC ist in Deutschland schon der Folgetag
    entry("9001", "2026-10-31T23:30:00.000Z", 59.29),
    entry("9002", "2026-10-15T10:00:00.000Z", 20, "voided"),
    entry("9003", "2026-05-01T10:00:00.000Z", 10),
  ],
  insuranceInvoices: [entry("9004", "2026-10-02T10:00:00.000Z", 4.5, "payment_due")],
  creditNotes: [entry("9001", "2026-10-03T10:00:00.000Z", 5, "refunded")],
};

const BILLING_PAGE = `<!doctype html>
<div role="tablist">
  <button role="tab" id="x-trigger-subscription">Abonnement</button>
  <button role="tab" id="x-trigger-invoices">Rechnungen</button>
</div>
<button>Abonnement kündigen</button>
<script>
  window.clicked = [];
  document.addEventListener("click", (e) => window.clicked.push(e.target.textContent));
  document.getElementById("x-trigger-invoices").onclick = () =>
    fetch("https://api.myxentra.com/functions/v1/chargebee-invoices", {
      method: "POST",
      headers: { authorization: "Bearer erfunden", apikey: "erfunden" },
    });
</script>`;

/** Ohne Sitzung lädt Xentra die Seite und leitet erst danach um */
const REDIRECT_PAGE = `<!doctype html>
<script>setTimeout(() => history.pushState({}, "", "/auth/login"), 300);</script>`;

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});

async function openFake(
  html: string,
  list: unknown = LIST,
): Promise<{ page: Page; context: BrowserContext; ctx: BrowserContextForRecipe; log: string[] }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.route("https://app.myxentra.com/**", (route) =>
    route.fulfill({ contentType: "text/html; charset=utf-8", body: html }),
  );
  await page.route("https://api.myxentra.com/**", (route) =>
    route.fulfill({
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify(list),
    }),
  );
  const log: string[] = [];
  const base = baseContext(recipe, { secrets: {}, log: (line) => log.push(line) });
  return { page, context, ctx: browserContext(base, page, context), log };
}

/** Ersetzt die Abrufe mit Sitzung (die gehen an `page.route` vorbei) und merkt sich den Aufruf */
function fakeDownload(
  ctx: BrowserContextForRecipe,
  fetchFile: BrowserContextForRecipe["fetchFile"],
) {
  const posts: { url: string; headers: unknown; data: unknown }[] = [];
  const context = {
    request: {
      post: async (url: string, options: { headers: unknown; data: unknown }) => {
        posts.push({ url, ...options });
        return {
          ok: () => true,
          status: () => 200,
          json: async () => ({ downloadUrl: "https://example.org/beleg.pdf?token=geheim" }),
        };
      },
    },
  } as unknown as BrowserContext;
  return { posts, ctx: { ...ctx, context, fetchFile } };
}

describe("Rezept xentra-de: Anmeldung", () => {
  it("erkennt die Abrechnung als angemeldet und die spätere Umleitung als nicht angemeldet", async () => {
    const signedIn = await openFake(BILLING_PAGE);
    expect(await recipe.isLoggedIn(signedIn.ctx)).toBe(true);
    await signedIn.context.close();

    const signedOut = await openFake(REDIRECT_PAGE);
    expect(await recipe.isLoggedIn(signedOut.ctx)).toBe(false);
    await signedOut.context.close();
  });

  it("meldet einen Fehler, wenn weder der Reiter noch die Anmeldung erscheint", async () => {
    const { page, context } = await openFake("<!doctype html><p>Unterkonto</p>");
    await expect(openBilling(page, 500)).rejects.toThrow("keinen Reiter");
    await context.close();
  });
});

describe("Rezept xentra-de: Liste und PDF", () => {
  it("liest Rechnungen und Gutschriften ab dem Datum, ohne Stornierte und ohne Gästenamen", async () => {
    const { page, context, ctx, log } = await openFake(BILLING_PAGE);
    const invoices = await recipe.listInvoices(ctx, { since: "2026-10-01" });
    expect(invoices.map(({ id, date, total, title }) => ({ id, date, total, title }))).toEqual([
      { id: "9001", date: "2026-11-01", total: 5929, title: "Xentra Rechnung 9001" },
      { id: "9004", date: "2026-10-02", total: 450, title: "Xentra Versicherung 9004" },
      { id: "gutschrift-9001", date: "2026-10-03", total: -500, title: "Xentra Gutschrift 9001" },
    ]);
    expect(JSON.stringify({ invoices, log })).not.toContain(GUEST);
    expect(await page.evaluate(() => (window as unknown as { clicked: string[] }).clicked)).toEqual(
      ["Rechnungen"],
    );
    await context.close();
  });

  it("meldet einen Fehler statt einer leeren Liste, wenn Xentra keinen Erfolg meldet", async () => {
    const { context, ctx } = await openFake(BILLING_PAGE, { success: false });
    await expect(recipe.listInvoices(ctx, { since: "2026-01-01" })).rejects.toThrow(
      "Rechnungsliste",
    );
    await context.close();
  });

  it("lädt das PDF mit den Anmeldedaten der Seite und nennt die befristete Adresse in keinem Fehler", async () => {
    const { context, ctx } = await openFake(BILLING_PAGE);
    const invoices = await recipe.listInvoices(ctx, { since: "2026-10-01" });
    const pdf = new TextEncoder().encode("%PDF-1.4 erfunden");

    const working = fakeDownload(ctx, async () => ({
      status: 200,
      contentType: "application/pdf",
      bytes: pdf,
    }));
    const file = await recipe.download(working.ctx, invoices[0]!);
    await recipe.download(working.ctx, invoices[2]!);
    expect(file).toEqual({ bytes: pdf, filename: "xentra-9001.pdf" });
    expect(working.posts.map((p) => p.data)).toEqual([
      { invoiceId: "9001" },
      { creditNoteId: "9001" },
    ]);
    expect(working.posts[0]!.headers).toEqual({
      authorization: "Bearer erfunden",
      apikey: "erfunden",
    });

    const broken = fakeDownload(ctx, async (url) => {
      throw new Error(`connect failed: ${url}`);
    });
    const error = await recipe.download(broken.ctx, invoices[0]!).catch((e: Error) => e);
    expect((error as Error).message).toContain("Das PDF ließ sich nicht laden");
    expect((error as Error).message).not.toContain("geheim");
    await context.close();
  });
});
