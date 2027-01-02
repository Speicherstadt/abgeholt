/**
 * Rezept vwfs-fleetonline-de im echten Chromium gegen eine erfundene Postbox. Alle Werte sind erfunden.
 */
import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import recipe from "../recipes/de/vwfs-fleetonline/recipe.ts";
import { baseContext, browserContext } from "../src/recipe/execute.ts";

const HOST = "fleetonline.vwfs.com";
const PDF = "%PDF-1.4 erfunden";
const TOKEN = "erfundenes-token";

const entry = (patch: object = {}) => ({
  DocumentDate: "2026-11-05T00:00:00",
  DocumentType: "DOCUMENTTYPE_INVOICE",
  DocumentNumber: "R-1",
  Amount: 1234.56,
  UekaId: "ueka-1",
  ...patch,
});

/** So viele Rechnungen mit eigener Nummer */
const entries = (count: number) =>
  Array.from({ length: count }, (_, i) => entry({ DocumentNumber: `R-${i}`, UekaId: `ueka-${i}` }));

interface Postbox {
  /** Einträge der Seite ab 1, samt Gesamtzahl, falls das Portal sie nennt */
  answer(page: number, pageSize: number): object;
  /** Status der Portal-API und des Downloads; Vorgabe 200 */
  status?: number;
  /** Ohne Sitzung leitet das Portal auf die Anmeldung um */
  signedOut?: boolean;
}

/** Postbox, die höchstens `cap` Einträge je Seite liefert */
const postbox = (items: object[], cap = Number.POSITIVE_INFINITY): Postbox => ({
  answer: (page, pageSize) => {
    const size = Math.min(pageSize, cap);
    return { TotalCount: items.length, Items: items.slice((page - 1) * size, page * size) };
  },
});

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});

/** Öffnet das erfundene Portal; `hosts` sammelt jeden aufgerufenen Host */
async function open(portal: Postbox) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const hosts = new Set<string>();
  await context.route(/^https?:/, (route) => {
    const request = route.request();
    const { host, pathname } = new URL(request.url());
    hosts.add(host);
    if (pathname.endsWith("/AntiForgery"))
      return route.fulfill({ json: { AntiForgeryToken: TOKEN } });
    if (pathname.endsWith("/GetUnreadInvoiceCount"))
      return route.fulfill({ status: portal.status ?? 200, json: 0 });
    if (pathname.endsWith("/GetDocuments")) {
      if (request.headers()["xsrf-token"] !== TOKEN) return route.fulfill({ status: 400 });
      const { Page, PageSize } = request.postDataJSON() as { Page: number; PageSize: number };
      return route.fulfill({ status: portal.status ?? 200, json: portal.answer(Page, PageSize) });
    }
    const script = portal.signedOut
      ? `<script>history.replaceState(null, "", "/FleetOnline.Login/")</script>`
      : "";
    return route.fulfill({ contentType: "text/html", body: `<!doctype html>${script}` });
  });
  // fetchFile geht am Routing der Seite vorbei
  context.request.get = (async (url: string) => {
    hosts.add(new URL(url).host);
    return {
      status: () => portal.status ?? 200,
      headers: () => ({ "content-type": "application/pdf" }),
      body: async () => Buffer.from(PDF),
    };
  }) as unknown as typeof context.request.get;
  const ctx = browserContext(baseContext(recipe, { secrets: {} }), page, context);
  return { ctx, hosts, close: () => context.close() };
}

async function list(portal: Postbox) {
  const { ctx, close } = await open(portal);
  try {
    return await recipe.listInvoices(ctx, { since: "2026-01-01" });
  } finally {
    await close();
  }
}

describe("Rezept vwfs-fleetonline-de", () => {
  it("liest Rechnung und Gutschrift, lädt das PDF und bleibt beim Portal", async () => {
    const credit = (number: string, amount: number) =>
      entry({
        DocumentType: "DOCUMENTTYPE_CREDITNOTE",
        DocumentNumber: number,
        Amount: amount,
      });
    const { ctx, hosts, close } = await open(
      postbox([entry(), credit("G-1", 5), credit("G-2", -7.5)]),
    );
    try {
      const found = await recipe.listInvoices(ctx, { since: "2026-01-01" });
      expect(found.map((i) => [i.id, i.date, i.total, i.documentKind])).toEqual([
        ["R-1", "2026-11-05", 123456, undefined],
        ["G-1", "2026-11-05", -500, undefined],
        ["G-2", "2026-11-05", -750, undefined],
      ]);
      const file = await recipe.download(ctx, found[0]!);
      expect(new TextDecoder().decode(file.bytes)).toBe(PDF);
      expect(hosts).toEqual(new Set([HOST]));
    } finally {
      await close();
    }
  });

  it("liefert Unbekanntes als sonstiges Dokument und lässt Älteres weg", async () => {
    const found = await list(
      postbox([entry({ DocumentType: "NEU" }), entry({ DocumentDate: "2025-12-31T00:00:00" })]),
    );
    expect(found.map((i) => i.documentKind)).toEqual(["other"]);
  });

  it("lässt das Vorzeichen außer bei Gutschriften so, wie das Portal es liefert", async () => {
    const found = await list(
      postbox([
        entry({ Amount: -50 }),
        entry({ DocumentType: "DOCUMENTTYPE_DEBITMEMO", DocumentNumber: "B-1", Amount: -12.34 }),
      ]),
    );
    expect(found.map((i) => i.total)).toEqual([-5000, -1234]);
  });

  it.each([
    ["Zahlungserinnerung", "DOCUMENTTYPE_PAYMENTREMINDER", "payment-reminder"],
    ["unbekanntes Dokument", "NEU", "other"],
  ])("liefert %s auch ohne Betrag", async (_, DocumentType, documentKind) => {
    const found = await list(postbox([entry({ DocumentType, Amount: null }), entry()]));
    expect(found.map((i) => [i.documentKind, i.total, i.currency])).toEqual([
      [documentKind, undefined, undefined],
      [undefined, 123456, "EUR"],
    ]);
  });

  it("übernimmt den Betrag einer Zahlungserinnerung, wenn das Portal ihn nennt", async () => {
    const [reminder] = await list(
      postbox([entry({ DocumentType: "DOCUMENTTYPE_PAYMENTREMINDER", Amount: 53.55 })]),
    );
    expect([reminder?.total, reminder?.currency]).toEqual([5355, "EUR"]);
  });

  it.each([
    ["ohne Datum", { DocumentDate: null }],
    ["ohne Betrag", { Amount: null }],
    ["ohne Download-Kennung", { UekaId: null }],
  ])("ist ein Fehler bei einem Eintrag %s, mit Name des Schritts", async (_, patch) => {
    await expect(list(postbox([entry(patch)]))).rejects.toThrow("› Dokumente auswerten:");
  });

  it("ist ein Fehler bei einer Antwort ohne Liste, eine leere Liste nicht", async () => {
    await expect(list({ answer: () => ({ TotalCount: 0 }) })).rejects.toThrow("› Postbox lesen");
    expect(await list(postbox([]))).toEqual([]);
  });

  it("verlangt eine neue Anmeldung, wenn die Sitzung mitten im Abruf abläuft", async () => {
    const expired = { ...postbox([entry()]), status: 401 };
    await expect(list(expired)).rejects.toMatchObject({ cause: { name: "LoginRequiredError" } });
    const { ctx, close } = await open(expired);
    try {
      const invoice = { id: "R-1", date: "2026-11-05", data: { uekaId: "ueka-1" } };
      await expect(recipe.download(ctx, invoice)).rejects.toThrow("Sitzung abgelaufen");
    } finally {
      await close();
    }
  });

  it.each([
    ["angemeldet", false],
    ["abgemeldet", true],
  ])("erkennt %s an der Adresse nach dem Öffnen", async (_, signedOut) => {
    const { ctx, close } = await open({ ...postbox([]), signedOut });
    try {
      expect(await recipe.isLoggedIn(ctx)).toBe(!signedOut);
    } finally {
      await close();
    }
  });

  it("meldet eine abgelaufene Sitzung als abgemeldet, eine Störung des Portals als Fehler", async () => {
    const check = async (status: number) => {
      const { ctx, close } = await open({ ...postbox([]), status });
      return recipe.isLoggedIn(ctx).finally(close);
    };
    expect(await check(401)).toBe(false);
    await expect(check(503)).rejects.toThrow("HTTP 503");
  });

  it("liest alle Seiten, auch wenn das Portal je Seite weniger liefert als verlangt", async () => {
    expect(await list(postbox(entries(120), 50))).toHaveLength(120);
  });

  it("liest alle Seiten, auch wenn die Antwort keine Gesamtzahl nennt", async () => {
    const { answer } = postbox(entries(150));
    const withoutTotal: Postbox = {
      answer: (page, pageSize) => ({ ...answer(page, pageSize), TotalCount: undefined }),
    };
    expect(await list(withoutTotal)).toHaveLength(150);
  });

  it("scheitert an der Obergrenze beim Blättern, statt Älteres still wegzulassen", async () => {
    await expect(list(postbox(entries(5001)))).rejects.toThrow("Mehr als 50 Seiten");
  });

  // Mit derselben Kennung behielte der Abruf nur das erste Dokument, und die Rechnung fehlte still
  it("gibt Mahnungen zu einer Rechnung eigene Kennungen, auch mit gleicher Belegnummer", async () => {
    const reminder = (date: string) =>
      entry({
        DocumentType: "DOCUMENTTYPE_PAYMENTREMINDER",
        DocumentDate: date,
        UekaId: `ueka-${date}`,
      });
    const found = await list(
      postbox([reminder("2026-12-20T00:00:00"), reminder("2026-12-05T00:00:00"), entry()]),
    );
    expect(new Set(found.map((i) => i.id)).size).toBe(3);
    expect(found.at(-1)?.id).toBe("R-1");
  });
});
