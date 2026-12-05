/**
 * Rezept skool im echten Chromium, ohne Portal: Der Zahlungsverlauf ist eine erfundene Seite, die ihre Rechnungen
 * wie Skool über `api2.skool.com/self/invoices` lädt. Alle Werte sind erfunden.
 */
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import recipe from "../recipes/global/skool/recipe.ts";

interface FakeHistory {
  /** Rechnungen der ersten Seite */
  count: number;
  hasMore: boolean;
  /** HTML nach der Liste, etwa ein Knopf */
  afterList: string;
}

function fakeInvoice(n: number) {
  return {
    invoice_id: `in_1Test${n}`,
    invoice_number: `TEST0000-${String(n).padStart(4, "0")}`,
    group: { name: "beispiel-community", metadata: { display_name: "Beispiel Community" } },
    invoice_created_at: 1_793_574_000 - n * 86_400,
    amount: 4900,
    currency: "usd",
  };
}

async function openFakeHistory(browser: Browser, history: FakeHistory): Promise<Page> {
  const page = await browser.newPage();
  const invoices = Array.from({ length: history.count }, (_, i) => fakeInvoice(i + 1));
  await page.route("https://api2.skool.com/**", (route) =>
    route.fulfill({
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ invoices, has_more: history.hasMore }),
    }),
  );
  await page.route("https://www.skool.com/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><main><div id="list"></div>${history.afterList}</main>
<script>
  window.clicked = [];
  document.addEventListener("click", (e) => window.clicked.push(e.target.textContent));
  fetch("https://api2.skool.com/self/invoices").then((r) => r.json()).then((page) => {
    for (const i of page.invoices) {
      const a = document.createElement("a");
      a.href = "/" + i.group.name + "/--/inv/" + i.invoice_id;
      a.textContent = i.invoice_number;
      document.getElementById("list").append(a);
    }
  });
</script>`,
    }),
  );
  return page;
}

function listInvoices(page: Page) {
  const ctx = {
    page,
    step: <T>(_name: string, fn: () => Promise<T> | T) => fn(),
    log: () => {},
  } as unknown as Parameters<typeof recipe.listInvoices>[0];
  return recipe.listInvoices(ctx, { since: "2020-01-01" });
}

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});

describe("Rezept skool: Knopf „Mehr laden“", () => {
  it("klickt keinen anderen Knopf, wenn Skool weitere Rechnungen meldet, „Mehr laden“ aber fehlt", async () => {
    // Unter der Liste steht nur ein anderer Knopf (hier: Mitgliedschaft kündigen), kein „Mehr laden“
    const page = await openFakeHistory(browser, {
      count: 20,
      hasMore: true,
      afterList: `<button type="button">Cancel membership</button>`,
    });
    await listInvoices(page).catch(() => {});
    expect(await page.evaluate(() => (window as unknown as { clicked: string[] }).clicked)).toEqual(
      [],
    );
    await page.close();
  });

  it("meldet einen Fehler statt Erfolg, wenn Skool weitere Rechnungen meldet, sie aber nicht gelesen werden", async () => {
    // has_more, aber kein Knopf: Die älteren Rechnungen fehlen, der Abruf darf nicht „erfolgreich“ sein
    const page = await openFakeHistory(browser, { count: 20, hasMore: true, afterList: "" });
    await expect(listInvoices(page)).rejects.toThrow();
    await page.close();
  });
});

describe("Rezept skool: Knopf „Mehr laden“ neben anderen Knöpfen der Seite", () => {
  it("klickt nur „Mehr laden“, auch wenn vor der Liste ein Knopf im Shadow DOM steht", async () => {
    // Ein Widget (etwa Chat oder Hilfe) mit Shadow DOM vor der Liste; Zeilen und Knopf stehen nebeneinander
    const page = await browser.newPage();
    const invoices = Array.from({ length: 45 }, (_, i) => fakeInvoice(i + 1));
    await page.route("https://api2.skool.com/**", (route) => {
      const offset = Number(new URL(route.request().url()).searchParams.get("o") ?? 0);
      return route.fulfill({
        contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify({
          invoices: invoices.slice(offset, offset + 20),
          has_more: offset + 20 < invoices.length,
        }),
      });
    });
    await page.route("https://www.skool.com/**", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><x-widget></x-widget><main><div id="list"><span id="more"></span></div></main>
<script>
  window.clicked = [];
  const root = document.querySelector("x-widget").attachShadow({ mode: "open" });
  root.innerHTML = "<button>Cancel membership</button>";
  root.querySelector("button").onclick = () => clicked.push("Cancel membership");
  let offset = 0;
  function load() {
    fetch("https://api2.skool.com/self/invoices?o=" + offset).then((r) => r.json()).then((page) => {
      for (const i of page.invoices) {
        const a = document.createElement("a");
        a.href = "/" + i.group.name + "/--/inv/" + i.invoice_id;
        a.textContent = i.invoice_number;
        document.getElementById("list").insertBefore(a, document.getElementById("more"));
      }
      offset += 20;
      const more = document.getElementById("more");
      more.innerHTML = page.has_more ? '<button type="button">Load more</button>' : "";
      const button = more.querySelector("button");
      if (button) button.onclick = () => { clicked.push("Load more"); load(); };
    });
  }
  load();
</script>`,
      }),
    );
    await listInvoices(page).catch(() => {});
    expect(await page.evaluate(() => (window as unknown as { clicked: string[] }).clicked)).toEqual(
      ["Load more", "Load more"],
    );
    await page.close();
  });
});
