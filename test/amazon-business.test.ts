/**
 * Rezept amazon-de mit einem Business-Konto im echten Chromium, ohne Portal: Bestellungen per POST orderHistory.
 * Die Seiten haben nur den Aufbau von Amazon; alle Werte sind erfunden. Popover und PDF sind dieselben wie beim
 * Privatkonto und stehen in amazon-browser.test.ts.
 */
import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import recipe from "../recipes/de/amazon/recipe.ts";
import { LoginRequiredError, RecipeStepError } from "../src/recipe/contract.ts";
import { baseContext, browserContext } from "../src/recipe/execute.ts";

const ORIGIN = "https://www.amazon.de";
const YEAR = new Date().getFullYear();

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});

interface Order {
  id: string;
  date: string;
  total?: string;
  /** Beschriftungen im Popover; ohne Angabe hat die Bestellung keinen Link „Rechnung“ */
  documents?: string[];
}

const order = (n: number, date: string, rest: Partial<Order> = {}): Order => ({
  id: `000-000000${n}-000000${n}`,
  date,
  total: "10,00 €",
  documents: ["Rechnung"],
  ...rest,
});

/** Ein Kasten je Bestellung wie im Fragment von /ab/your-orders/orderHistory */
function orderBox({ id, date, total, documents }: Order) {
  const popover = JSON.stringify({
    activate: "onclick",
    url: `/your-orders/invoice/popover?orderId=${id}&ref=test`,
  }).replaceAll('"', "&quot;");
  const trigger = documents
    ? `<span class="a-declarative" data-action="a-popover" data-a-popover="${popover}"><a href="javascript:void(0)">Rechnung</a></span>`
    : "";
  return `<div class="a-box-group a-spacing-top-base">
  <div class="a-box a-color-offset-background"><div class="a-box-inner">
    <div class="a-row"><span>Bestellung aufgegeben</span></div>
    <div class="a-row"><span>${date}</span></div>
    ${total ? `<div class="a-row"><span>Gesamt</span></div><div class="a-row"><span>${total}</span></div>` : ""}
    <div class="a-row"><span>Bestellnr.</span> <span dir="auto">${id}</span></div>
    ${trigger}
  </div></div>
  <div class="a-box"><div class="a-box-inner"><a href="/dp/B000000000">Ein Artikel</a></div></div>
</div>`;
}

/** Aufbau wie am Portal (geprüft 2027-01): Der Hinweis auf ein leeres Jahr steht vor der Liste, nicht darin */
function fragment(orders: Order[], hasNext: boolean, emptyYear = false) {
  const message = emptyYear
    ? '<div id="noOrdersMessage">Du hast keine Bestellungen aufgegeben.</div>'
    : "";
  return `<div id="orderHistoryMessages">${message}</div>
<div id="yourOrderHistorySection">${orders.map(orderBox).join("")}</div>
<ul class="a-pagination"><li class="${hasNext ? "a-last" : "a-disabled a-last"}"><a href="#pagination/next/">Weiter</a></li></ul>`;
}

const FILTER = `<select id="orderedAndPaidByFilterDropdown">
<option value="yoYourOrdersPaidByYou">Von mir</option><option value="yoAllOrders_TEST" selected>Alle</option></select>`;

interface Portal {
  /** Bestellungen je Jahr und Seite */
  pages?: Record<string, Order[][]>;
  /** orderHistory antwortet immer so */
  answer?: { status?: number; body: string };
  token?: string;
  filter?: string;
  /** Ohne Blättern, wie am Portal bei einem Jahr mit einer Seite (geprüft 2026-12) */
  pagination?: boolean;
  /** Ab der zweiten Seite antwortet orderHistory so */
  laterPages?: string;
}

/** Listet die Rechnungen auf; `requests` nennt die Aufrufe von orderHistory */
async function list(
  {
    pages = {},
    answer,
    token = "TESTTOKEN",
    filter = FILTER,
    pagination = true,
    laterPages,
  }: Portal,
  since: string,
) {
  const context = await browser.newContext();
  const requests: { page: string; token?: string; orderedBy: string }[] = [];
  await context.route(`${ORIGIN}/**`, (route) => {
    const request = route.request();
    const html = (body: string, status = 200) =>
      route.fulfill({ status, contentType: "text/html; charset=utf-8", body });
    if (new URL(request.url()).pathname !== "/ab/your-orders/orderHistory") {
      return html(`<!doctype html><meta name="ab-yo-csrf-token" content="x">
<meta name="anti-csrftoken-a2z" content="${token}"><h1>Meine Bestellungen</h1>${filter}`);
    }
    const form = new URLSearchParams(request.postData() ?? "");
    const { pageNumber, filters } = JSON.parse(form.get("orderHistoryRequestString") ?? "{}");
    const year: string = filters.time.id;
    requests.push({
      page: `${year}/${pageNumber}`,
      token: request.headers()["anti-csrftoken-a2z"],
      orderedBy: filters.orderedAndPaidBy.id,
    });
    if (laterPages && pageNumber > 0) return html(laterPages);
    if (answer) return html(answer.body, answer.status);
    const ofYear = pages[year] ?? [];
    const body = fragment(
      ofYear[pageNumber] ?? [],
      pageNumber < ofYear.length - 1,
      ofYear.length === 0,
    );
    return html(pagination ? body : body.replace(/<ul class="a-pagination">.*<\/ul>/, ""));
  });
  const fetchFile = async (url: string) => {
    const id = new URL(url, ORIGIN).searchParams.get("orderId");
    const labels = Object.values(pages)
      .flat(2)
      .find((o) => o.id === id)?.documents;
    const links = (labels ?? []).map(
      (label) => `<a href="/documents/download/${crypto.randomUUID()}/invoice.pdf">${label}</a>`,
    );
    return {
      status: 200,
      contentType: "text/html",
      bytes: new TextEncoder().encode(links.join("")),
    };
  };
  const page = await context.newPage();
  const base = baseContext(recipe, { secrets: {} });
  try {
    const result = await recipe
      .listInvoices({ ...browserContext(base, page, context), fetchFile }, { since })
      .then(
        (invoices) => ({ invoices, error: undefined }),
        (error: unknown) => ({ invoices: undefined, error }),
      );
    return { ...result, requests };
  } finally {
    await context.close();
  }
}

describe("Rezept amazon-de: Business-Konto", () => {
  it("blättert durch orderHistory und hört am Stichtag auf", async () => {
    const { invoices, requests } = await list(
      {
        pages: {
          [YEAR]: [
            [
              order(1, `2. März ${YEAR}`, { total: "21,60 €" }),
              order(2, `1. März ${YEAR}`, { documents: undefined }),
            ],
            [
              order(3, `5. Februar ${YEAR}`, {
                total: "1.234,56 €",
                documents: ["Rechnung", "Gutschrift"],
              }),
              order(4, `31. Dezember ${YEAR - 1}`),
            ],
            [order(5, `1. Dezember ${YEAR - 1}`)],
          ],
        },
      },
      `${YEAR}-01-01`,
    );
    expect(invoices?.map(({ id, date, total }) => [id, date, total])).toEqual([
      ["000-0000001-0000001/Rechnung", `${YEAR}-03-02`, 2160],
      ["000-0000003-0000003/Rechnung", `${YEAR}-02-05`, undefined],
      ["000-0000003-0000003/Gutschrift", `${YEAR}-02-05`, undefined],
    ]);
    // Seite 3 fragt es nicht mehr ab; wessen Bestellungen, kommt aus der Vorauswahl der Seite
    expect(requests).toEqual([
      { page: `${YEAR}/0`, token: "TESTTOKEN", orderedBy: "yoAllOrders_TEST" },
      { page: `${YEAR}/1`, token: "TESTTOKEN", orderedBy: "yoAllOrders_TEST" },
    ]);
  });

  it("geht ins Vorjahr, auch wenn das laufende Jahr ausdrücklich leer ist", async () => {
    const { invoices, requests } = await list(
      { pages: { [YEAR - 1]: [[order(1, `9. Juli ${YEAR - 1}`)]] } },
      `${YEAR - 1}-01-01`,
    );
    expect(invoices?.map(({ id }) => id)).toEqual(["000-0000001-0000001/Rechnung"]);
    expect(requests.map(({ page }) => page)).toEqual([`${YEAR}/0`, `${YEAR - 1}/0`]);
  });

  it.each([
    ["fehlt", ""],
    ["leer bleibt", '<select id="orderedAndPaidByFilterDropdown"></select>'],
  ])(
    "scheitert, wenn der Filter „wessen Bestellungen“ %s",
    async (_, filter) => {
      const { error, requests } = await list({ filter }, `${YEAR}-01-01`);
      expect((error as RecipeStepError).step).toBe("Bestellungen öffnen");
      expect((error as RecipeStepError).message).toContain("wessen Bestellungen");
      expect(requests).toEqual([]);
    },
    40_000,
  );

  it.each([
    [10, [`${YEAR}/0`, `${YEAR}/1`]],
    [9, [`${YEAR}/0`]],
  ])(
    "fragt ohne „Weiter“ nach %i Bestellungen nur nach einer vollen Seite weiter",
    async (count, asked) => {
      const orders = Array.from({ length: count }, (_, i) =>
        order(i, `2. März ${YEAR}`, { documents: undefined }),
      );
      const { error, requests } = await list(
        { pages: { [YEAR]: [orders] }, pagination: false },
        `${YEAR}-01-01`,
      );
      expect(error).toBeUndefined();
      expect(requests.map(({ page }) => page)).toEqual(asked);
    },
  );

  const march = `2. März ${YEAR}`;
  it.each<[string, Portal, string]>([
    ["einem HTTP-Fehler", { answer: { status: 403, body: "Forbidden" } }, "HTTP 403"],
    ["fehlendem Token", { token: "" }, "Token der Seite fehlt"],
    ["einer fremden Seite", { answer: { body: "<h1>Hoppla</h1>" } }, "ohne Liste"],
    [
      "einer Liste ohne Bestellungen und ohne Hinweis „keine Bestellungen“",
      { answer: { body: '<div id="yourOrderHistorySection"></div>' } },
      "ohne Liste",
    ],
    [
      "einer leeren Seite mit „Weiter“",
      { answer: { body: fragment([], true, true) } },
      "ohne Liste",
    ],
    [
      "einer fremden Seite beim Blättern",
      {
        pages: { [YEAR]: [[order(1, march)], [order(2, march)]] },
        laterPages: "<h1>Hoppla</h1>",
      },
      "ohne Liste",
    ],
    ["unlesbarem Datum", { pages: { [YEAR]: [[order(1, "irgendwann")]] } }, "lesbares Datum"],
    ["fehlender Nummer", { pages: { [YEAR]: [[order(1, march, { id: "?" })]] } }, "lesbare Nummer"],
    [
      "fehlender Summe",
      { pages: { [YEAR]: [[order(1, march, { total: undefined })]] } },
      "lesbare Summe",
    ],
    [
      "mehr als 100 Seiten",
      { answer: { body: fragment([order(1, march, { documents: undefined })], true) } },
      "Nach 100 Seiten",
    ],
  ])("scheitert im Schritt statt mit „0 Rechnungen“ bei %s", async (_, portal, message) => {
    const { error } = await list(portal, `${YEAR}-01-01`);
    expect(error).toBeInstanceOf(RecipeStepError);
    expect((error as RecipeStepError).step).toBe(`Bestellungen ${YEAR} lesen`);
    expect((error as RecipeStepError).message).toContain(message);
  });

  it("verlangt die Anmeldung, wenn statt der Bestellungen die Anmeldeseite kommt", async () => {
    const body = `<form name="signIn" method="post" action="${ORIGIN}/ap/signin"></form>`;
    const { error } = await list({ answer: { body } }, `${YEAR}-01-01`);
    expect((error as RecipeStepError).cause).toBeInstanceOf(LoginRequiredError);
  });
});
