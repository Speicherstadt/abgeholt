/**
 * Rezept chatgpt im echten Chromium gegen ein erfundenes ChatGPT. Alle Werte sind erfunden.
 */
import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import recipe from "../recipes/global/chatgpt/recipe.ts";
import { baseContext, browserContext } from "../src/recipe/execute.ts";

const entry = (id: string, patch: object = {}) => ({
  type: "invoice",
  id,
  created_at: "2026-11-05T10:00:00Z",
  amount: 2300,
  currency: "eur",
  status: "paid",
  invoice_url: `https://invoice.stripe.com/i/acct_beispiel/${id}?s=ap`,
  ...patch,
});

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});

/** `pages` sind die Seiten der Liste; `sent` sammelt, wohin das Token ging */
async function list(pages: object[][]) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const sent: string[] = [];
  await context.route(/^https?:/, (route) => {
    const { host, pathname, searchParams } = new URL(route.request().url());
    if (route.request().headers().authorization) sent.push(host);
    if (pathname === "/api/auth/session")
      return route.fulfill({ json: { accessToken: "beispiel" } });
    if (pathname.startsWith("/backend-api/accounts/"))
      return route.fulfill({ json: { account_ordering: ["konto"] } });
    if (pathname === "/backend-api/payments/transaction-history") {
      const n = Number(searchParams.get("cursor") ?? 0);
      const next = n + 1 < pages.length ? String(n + 1) : null;
      return route.fulfill({ json: { transactions: pages[n], next_cursor: next } });
    }
    return route.fulfill({ contentType: "text/html", body: "<title>ChatGPT</title>" });
  });
  try {
    const ctx = browserContext(baseContext(recipe, { secrets: {} }), page, context);
    return { found: await recipe.listInvoices(ctx, { since: "2026-01-01" }), sent };
  } finally {
    await context.close();
  }
}

describe("Rezept chatgpt", () => {
  it("liest alle Seiten, nur bezahlte Rechnungen, und schickt das Token nur an chatgpt.com", async () => {
    const { found, sent } = await list([
      [
        entry("a"),
        entry("b", { status: "open" }),
        entry("c", { type: "other", status: undefined }),
      ],
      [entry("d", { amount: -500 })],
    ]);
    expect(found.map((i) => [i.id, i.total, i.currency])).toEqual([
      ["a", 2300, "EUR"],
      ["d", -500, "EUR"],
    ]);
    expect(found[0]?.data).toEqual({
      pdf: "https://pay.stripe.com/invoice/acct_beispiel/a/pdf?s=ap",
    });
    expect(new Set(sent)).toEqual(new Set(["chatgpt.com"]));
  });

  it.each([
    ["ohne Art", { type: undefined }],
    ["ohne Status", { status: undefined }],
    ["ohne Betrag", { amount: undefined }],
    ["ohne Datum", { created_at: undefined }],
    ["mit fremdem Link", { invoice_url: "https://example.com/i/a/b" }],
  ])("ist ein Fehler bei einem Eintrag %s, mit Name des Schritts", async (_, patch) => {
    await expect(list([[entry("a", patch)]])).rejects.toThrow("› Check transaction history:");
  });
});
