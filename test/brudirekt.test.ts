/**
 * Rezept brudirekt-de im echten Chromium gegen ein erfundenes Nutzerportal. Alle Werte sind erfunden.
 */
import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import recipe from "../recipes/de/brudirekt/recipe.ts";
import type { InvoiceRef } from "../src/recipe/contract.ts";
import { baseContext, browserContext } from "../src/recipe/execute.ts";

const HOST = "nutzerportal.brunata-muenchen.de";
const PDF = "%PDF-1.4 erfunden";

const general = (patch: object = {}) => ({
  Document: "1",
  DocType: "A",
  DocPart: "000",
  DocVers: "00",
  ArObjectRcm: "X",
  ArcDocId: "beispiel",
  DocName: "Abrechnung 2025",
  DownlName: "Abrechnung.pdf",
  Docart: "Y",
  KpSource: "Z",
  EaErstelldat: "2026-03-04T00:00:00.000Z",
  Eatyp: "01",
  ...patch,
});

const uvi = (from: string, to: string) => ({
  uvi: true,
  PropertyId: "P",
  UserUnitID: "U",
  BusinessPartnerID: "B",
  VaNr: "1",
  VaFrom: `${from}T00:00:00.000Z`,
  VaTo: `${to}T00:00:00.000Z`,
});

/** Startseite mit Verbrauchsstand, Dokumentenansicht mit dem SAPUI5-Modell, soweit das Rezept es liest */
const portal = (documents: object[], reading: string) => `<!doctype html>
<a href="#">Abmelden</a><main></main>
<script>
  const model = (values) => ({ getProperty: (path) => values[path] });
  const models = {
    Documents: model({ "/groups": [{ documents: ${JSON.stringify(documents)} }] }),
    appProperties: model({ "/isLoadDocumentsBusy": false }),
  };
  const view = {
    getViewName: () => "bme.np.documents.view.Documents",
    getModel: (name) => models[name],
  };
  window.sap = { ui: { getCore: () => ({ byId: (id) => (id === "docs" ? { getParent: () => view } : undefined) }) } };
  const render = () => {
    document.querySelector("main").innerHTML = location.hash.startsWith("#/Docu~")
      ? '<div id="docs"><h2>Meine Dokumente</h2></div>'
      : "<h2>${reading}</h2>";
  };
  addEventListener("hashchange", render);
  render();
</script>`;

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});

/** Holt Liste und erstes PDF; `hosts` sammelt jeden aufgerufenen Host */
async function fetchAll(documents: object[], reading = "15.11.2026", since = "2026-01-01") {
  const context = await browser.newContext();
  const page = await context.newPage();
  const hosts = new Set<string>();
  await context.route(/^https?:/, (route) => {
    hosts.add(new URL(route.request().url()).host);
    return route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: portal(documents, reading),
    });
  });
  // fetchFile geht am Routing der Seite vorbei
  context.request.get = (async (url: string) => {
    hosts.add(new URL(url).host);
    return { status: () => 200, headers: () => ({}), body: async () => Buffer.from(PDF) };
  }) as typeof context.request.get;
  try {
    const ctx = browserContext(baseContext(recipe, { secrets: {} }), page, context);
    const found: InvoiceRef[] = await recipe.listInvoices(ctx, { since });
    const file = found[0] ? await recipe.download(ctx, found[0]) : null;
    return { found, file, hosts };
  } finally {
    await context.close();
  }
}

describe("Rezept brudirekt-de", () => {
  it("listet Abrechnung und Verbrauchsinformation, lädt das PDF und bleibt beim Portal", async () => {
    const { found, file, hosts } = await fetchAll([general(), uvi("2026-01-01", "2026-12-31")]);
    expect(found.map((d) => [d.date, d.documentKind])).toEqual([
      ["2026-11-15", "consumption-information"],
      ["2026-03-04", "invoice"],
    ]);
    expect(new TextDecoder().decode(file?.bytes)).toBe(PDF);
    expect(hosts).toEqual(new Set([HOST]));
  });

  it("lässt Dokumente vor dem Zeitraum weg", async () => {
    const { found } = await fetchAll([general()], "15.11.2026", "2026-03-05");
    expect(found).toEqual([]);
  });

  it.each([
    ["ohne Datum", general({ EaErstelldat: undefined })],
    ["ohne Titel", general({ DocName: " " })],
    ["ohne Schlüssel", general({ ArcDocId: undefined })],
    ["ohne Ende des Verbrauchszeitraums", { ...uvi("2026-01-01", "2026-12-31"), VaTo: null }],
  ])("ist ein Fehler bei einem Eintrag %s, mit Name des Schritts", async (_, entry) => {
    await expect(fetchAll([entry])).rejects.toThrow("› Dokumente und Versionen zuordnen:");
  });

  // Sonst trägt das PDF eines Zeitraums ohne Stand das Enddatum in der Zukunft, und die fertige Fassung
  // bekäme später dieselbe ID und würde nie mehr geladen.
  it("vergibt vor dem ersten Stand eines Zeitraums nicht Datum und ID der fertigen Fassung", async () => {
    const entry = uvi("2027-01-01", "2027-12-31");
    const before = await fetchAll([entry], "31.12.2026");
    const after = await fetchAll([entry], "31.12.2027");
    expect(before.found[0]?.date).toBe("2027-01-01");
    expect(after.found[0]?.date).toBe("2027-12-31");
    expect(before.found[0]?.id).not.toBe(after.found[0]?.id);
  });
});
