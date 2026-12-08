/**
 * Rezept temu-de im echten Chromium, ohne Portal: „Deine Bestellungen“ ist eine erfundene Seite, die ihre
 * Bestellungen wie Temu über `/api/bg/aristotle/user_order_list` lädt, beim Scrollen weitere. Alle Werte sind
 * erfunden.
 */
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import temu, { loadOrders } from "../recipes/de/temu/recipe.ts";
import type { BrowserContextForRecipe } from "../src/recipe/contract.ts";

/** Erfundene Bestellung n, je höher n, desto älter (ein Tag je Nummer) */
function fakeOrder(n: number, status = "Zugestellt") {
  return {
    parent_order_sn: `PO-TEST-${String(n).padStart(4, "0")}`,
    parent_order_time: 1_793_574_000 - n * 86_400,
    status_prompt: status,
    price_desc: { currency: "EUR", display_amount: "12,34" },
  };
}

const orderDay = (n: number) =>
  new Date(fakeOrder(n).parent_order_time * 1000).toISOString().slice(0, 10);

interface FakeResponse {
  status?: number;
  contentType?: string;
  body: string;
}

const list = (orders: unknown[], hasNext: boolean): FakeResponse => ({
  body: JSON.stringify({ view_orders: orders, has_next_page: hasNext }),
});

interface FakeOrders {
  /** Antworten der Bestellliste, nach dem Namen im Aufruf (`?p=…`) */
  responses: Record<string, FakeResponse>;
  /** Diese Antworten lädt die Seite beim Öffnen, nacheinander */
  onLoad: string[];
  /** Je Scrollen die nächste Gruppe von Antworten; danach lädt Scrollen nichts mehr */
  onWheel?: string[][];
}

async function openFakeOrders(browser: Browser, fake: FakeOrders): Promise<Page> {
  const page = await browser.newPage();
  await page.route("https://www.temu.com/api/**", (route) => {
    const name = new URL(route.request().url()).searchParams.get("p") ?? "";
    const response = fake.responses[name];
    if (!response) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({
      status: response.status ?? 200,
      contentType: response.contentType ?? "application/json",
      body: response.body,
    });
  });
  await page.route("https://www.temu.com/bgt_orders.html", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><main style="height: 5000px">Deine Bestellungen</main>
<script>
  const pause = () => new Promise((resolve) => setTimeout(resolve, 100));
  const load = (names) => names.reduce((prev, name) => prev
    .then(() => fetch("/api/bg/aristotle/user_order_list?p=" + name))
    .then((r) => r.text(), () => {})
    .then(pause), Promise.resolve());
  load(${JSON.stringify(fake.onLoad)});
  const wheel = ${JSON.stringify(fake.onWheel ?? [])};
  let next = 0;
  addEventListener("wheel", () => { if (next < wheel.length) load(wheel[next++]); }, { passive: true });
</script>`,
    }),
  );
  return page;
}

/** Ruft das Rezept auf der erfundenen Seite ab wie die App; Schritte laufen direkt, das Protokoll wird gesammelt */
async function fetchInvoices(page: Page, since = "2020-01-01") {
  const log: string[] = [];
  const ctx = {
    page,
    step: <T>(_name: string, fn: () => Promise<T> | T) => Promise.resolve(fn()),
    log: (line: string) => log.push(line),
  } as unknown as BrowserContextForRecipe;
  const invoices = await temu.listInvoices(ctx, { since });
  return { ids: invoices.map((i) => i.id), log };
}

const sn = (...numbers: number[]) => numbers.map((n) => fakeOrder(n).parent_order_sn);

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});

describe("Rezept temu-de: nur Antworten mit Bestellliste zählen", () => {
  const broken: Record<string, FakeResponse> = {
    "eine unlesbare Antwort": { contentType: "text/html", body: "<html>Bitte warten</html>" },
    "eine fremde Antwort": { body: JSON.stringify({ success: true, unread_count: 3 }) },
    "eine Fehlerantwort": { status: 429, ...list([], false) },
    "eine unerwartet geformte Antwort": list([{ foo: 1 }], false),
  };

  it.each(Object.keys(broken))(
    "%s beendet das Nachladen nicht, sonst fehlen ältere Quittungen ohne Hinweis",
    async (kind) => {
      const page = await openFakeOrders(browser, {
        responses: {
          "1": list([fakeOrder(1), fakeOrder(2), fakeOrder(3)], true),
          bad: broken[kind]!,
          "2": list([fakeOrder(4), fakeOrder(5)], false),
        },
        onLoad: ["1", "bad"],
        onWheel: [["2"]],
      });
      const { ids } = await fetchInvoices(page);
      expect(ids).toEqual(sn(1, 2, 3, 4, 5));
      await page.close();
    },
  );
});

describe("Rezept temu-de: jede Bestellung zählt einmal", () => {
  it("eine doppelt geschickte Seite ergibt keine doppelten Quittungen und keine zu hohe Zahl im Protokoll", async () => {
    const page = await openFakeOrders(browser, {
      responses: { "1": list([fakeOrder(1), fakeOrder(2, "Storniert"), fakeOrder(3)], false) },
      onLoad: ["1", "1"],
    });
    const { ids, log } = await fetchInvoices(page);
    expect(ids).toEqual(sn(1, 3));
    expect(log).toContain("2 Bestellungen mit Quittung, 1 unbezahlt oder storniert");
    await page.close();
  });

  it("hört an der tatsächlich ältesten Bestellung auf, sonst lädt es weiter und meldet fälschlich einen Fehler", async () => {
    // Die zweite Seite ist nicht sortiert: Die älteste Bestellung (6, vor `since`) steht nicht am Ende
    const page = await openFakeOrders(browser, {
      responses: {
        "1": list([fakeOrder(1), fakeOrder(2), fakeOrder(3)], true),
        "2": list([fakeOrder(6), fakeOrder(4), fakeOrder(5)], true),
      },
      onLoad: ["1"],
      onWheel: [["2"]],
    });
    const { ids } = await fetchInvoices(page, orderDay(5));
    expect(ids).toEqual(sn(1, 2, 3, 4, 5));
    await page.close();
  });
});

describe("Rezept temu-de: unvollständiger Abruf ist ein Fehler", () => {
  it("meldet einen Fehler, wenn Temu ältere Bestellungen meldet, aber nichts mehr kommt, sonst fehlen sie ohne Hinweis", async () => {
    const page = await openFakeOrders(browser, {
      responses: { "1": list([fakeOrder(1), fakeOrder(2)], true) },
      onLoad: ["1"],
    });
    await expect(fetchInvoices(page)).rejects.toThrow(/ältere Bestellungen/);
    await page.close();
  });

  it("meldet einen Fehler, wenn Scrollen nur dieselbe Seite noch einmal bringt, sonst fehlen ältere ohne Hinweis", async () => {
    const page = await openFakeOrders(browser, {
      responses: { "1": list([fakeOrder(1), fakeOrder(2)], true) },
      onLoad: ["1"],
      onWheel: [["1"]],
    });
    await expect(fetchInvoices(page)).rejects.toThrow(/ältere Bestellungen/);
    await page.close();
  });

  it("meldet einen Fehler, wenn nach der Höchstzahl der Runden noch ältere Bestellungen fehlen", async () => {
    const page = await openFakeOrders(browser, {
      responses: {
        "1": list([fakeOrder(1)], true),
        "2": list([fakeOrder(2)], true),
        "3": list([fakeOrder(3)], true),
        "4": list([fakeOrder(4)], true),
      },
      onLoad: ["1"],
      onWheel: [["2"], ["3"], ["4"]],
    });
    await expect(loadOrders(page, "2020-01-01", { maxRounds: 2 })).rejects.toThrow(/nach 2 Runden/);
    await page.close();
  });

  it("eine verspätet wiederholte erste Seite nach der letzten macht den Abruf nicht fälschlich zum Fehler", async () => {
    const page = await openFakeOrders(browser, {
      responses: {
        "1": list([fakeOrder(1), fakeOrder(2)], true),
        "2": list([fakeOrder(3)], false),
      },
      onLoad: ["1"],
      onWheel: [["2", "1"]],
    });
    const { ids } = await fetchInvoices(page);
    expect(ids).toEqual(sn(1, 2, 3));
    await page.close();
  });

  it("eine leere letzte Seite beendet den Abruf mit Erfolg, sonst gälte jeder solche Abruf als Fehler", async () => {
    const page = await openFakeOrders(browser, {
      responses: { "1": list([fakeOrder(1), fakeOrder(2)], true), ende: list([], false) },
      onLoad: ["1"],
      onWheel: [["ende"]],
    });
    const { ids } = await fetchInvoices(page);
    expect(ids).toEqual(sn(1, 2));
    await page.close();
  });
});
