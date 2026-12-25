/**
 * Rezepte mit Obergrenze beim Blättern scheitern, statt unvollständig als Erfolg zu enden; dazu Zeilen ohne
 * lesbares Datum bei Google und AliExpress. Im echten Chromium gegen erfundene Seiten.
 */
import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import aliexpress from "../recipes/de/aliexpress/recipe.ts";
import google, { parseDate } from "../recipes/de/google/recipe.ts";
import claude from "../recipes/global/claude/recipe.ts";
import github from "../recipes/global/github/recipe.ts";
import { type AnyRecipe, fakeContext, type Portal, startBrowser } from "./recipe-gaps-helpers.ts";

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});

const list = (recipe: AnyRecipe, portal: Portal, since = "2026-01-01") =>
  startBrowser(browser, portal, (tab) => fakeContext(recipe, tab).listInvoices({ since }));

const order = (date: string) =>
  `<div class="order-item"><a href="/p/order/detail.html?orderId=81">Details</a>
    <div>${date}</div><div>Gesamt: 5,00€</div></div>`;
/** Bestellungen; mit `more` kommt bei jedem Klick eine weitere dazu, ohne Ende */
const orders =
  (rows: string, more = false): Portal =>
  () =>
    `<div id="list">${rows}</div>${
      more
        ? `<button onclick="list.append(list.lastElementChild.cloneNode(true))">Weitere Bestellungen anzeigen</button>`
        : ""
    }`;

describe("Rezept aliexpress-de", () => {
  it("scheitert an einer Bestellung ohne lesbares Datum", async () => {
    const portal = orders(order("gestern") + order("9. Nov 2026"));
    await expect(list(aliexpress, portal)).rejects.toThrow(/Datum/);
  });

  it("scheitert an der Obergrenze beim Nachladen", async () => {
    await expect(list(aliexpress, orders(order("9. Nov 2026"), true))).rejects.toThrow(/Seiten/);
  }, 60_000);
});

const row = (text: string, amount = "−5,00 €") =>
  `<div role="row" data-x><span data-info-message='["Google One"]'></span>
    <span data-info-message='["${text}"]'></span><span data-info-message='["${amount}"]'></span></div>`;
const activities =
  (rows: string, more = false): Portal =>
  (url) =>
    url.host === "pay.google.com"
      ? `<iframe src="https://payments.google.com/timelineview"></iframe>`
      : `<meta charset="utf-8"><div id="list">${rows}</div>${
          more
            ? `<div onclick="list.append(list.lastElementChild.cloneNode(true))">Weitere Transaktionen anzeigen</div>`
            : ""
        }`;

describe("Rezept google-de", () => {
  it("vergleicht mit dem Tag in Deutschland, nicht in UTC", () => {
    // 00:30 Uhr in Berlin am 1. Dezember, in UTC noch der 30. November
    expect(parseDate("1. Dez. · Google One", new Date("2026-11-30T23:30:00Z"))).toBe("2026-12-01");
    expect(parseDate("1. Jan. · Google One", new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-01");
  });

  it("scheitert an einer Transaktion ohne lesbares Datum", async () => {
    await expect(list(google, activities(row("Irgendwann · Speicher")))).rejects.toThrow(/Datum/);
  });

  it("scheitert an einem Betrag, den es nicht lesen kann", async () => {
    const portal = activities(row("9. Nov. 2026 · Speicher", "CHF 5.00"));
    await expect(list(google, portal)).rejects.toThrow(/Betrag/);
  });

  it("Zeilen ohne Betrag stören nicht", async () => {
    expect(await list(google, activities(row("Überschrift", "")))).toEqual([]);
  });

  it("scheitert an der Obergrenze beim Nachladen", async () => {
    const portal = activities(row("9. Nov. 2026 · Speicher"), true);
    await expect(list(google, portal)).rejects.toThrow(/Seiten/);
  }, 60_000);
});

/** Zahlungshistorie, die immer eine nächste Seite hat; Datum aller Zahlungen `date` */
const history =
  (date: string): Portal =>
  (url) =>
    url.pathname.startsWith("/account/billing/history")
      ? `<h1>Payment history</h1><ul><li><time>${date}</time> <span class="amount">$4.00</span>
          <a href="/account/receipt/ch_1">Download receipt</a></li></ul>
          <a href="/account/billing/history?p=${Number(url.searchParams.get("p")) + 1}">Next</a>`
      : "<p>no organizations</p>";

describe("Rezept github", () => {
  it("scheitert an der Obergrenze der Seiten", async () => {
    await expect(list(github, history("2026-11-01"))).rejects.toThrow(/pages/);
  }, 60_000);

  it("endet an der Obergrenze ohne Fehler, wenn alles dort vor dem Stichtag liegt", async () => {
    await expect(list(github, history("2020-01-01"))).resolves.toHaveLength(50);
  }, 60_000);
});

const billing: Portal = (url) => {
  if (url.pathname === "/api/organizations") return [{ uuid: "org" }];
  if (url.pathname.startsWith("/api/stripe/"))
    return {
      invoices: [
        {
          invoice_number: "A-1",
          status: "paid",
          total: 100,
          currency: "usd",
          created_ts: Date.parse("2026-11-01") / 1000,
          invoice_pdf_url: "https://pay.stripe.example/a.pdf",
        },
      ],
      has_more: true,
      next_page: "n",
    };
  return "<title>Billing</title>";
};

describe("Rezept claude", () => {
  it("scheitert an der Obergrenze der Seiten", async () => {
    await expect(list(claude, billing)).rejects.toThrow(/pages/);
  }, 60_000);
});
