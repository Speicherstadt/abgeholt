/**
 * Rezept amazon-seller-central-de gegen erfundene Seiten von Seller Central: PDF-Zeilen werden gelesen,
 * CSV-Zeilen übersprungen, der Download-Aufruf sendet die Werte der Portalschaltfläche URL-kodiert.
 */
import { type Browser, type BrowserContext, chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import recipe, {
  extractPdfTotal,
  invoicePayload,
  parsePdfTotal,
  parsePortalDate,
  type SellerFeeInvoiceData,
} from "../recipes/de/amazon-seller-central/recipe.ts";
import { LoginRequiredError, RecipeStepError } from "../src/recipe/contract.ts";
import { baseContext, browserContext } from "../src/recipe/execute.ts";

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});

const row = (options: {
  kind: string;
  marketplace: string;
  fileType: "PDF" | "CSV";
  invoice: string;
  endDate: string;
  filter?: string;
  value?: string;
  rarId?: string;
  shedDocumentName?: string;
}) => {
  const filter = options.filter ?? "AEU_TEST";
  const value = options.value ?? "urn:alx:ver:test-1";
  const rarId = options.rarId ?? "";
  const shed = options.shedDocumentName ?? "";
  // 17 Zellen wie im Portal: drei versteckte, zehn beschriftete, drei versteckte, eine Aktion
  return `<tr>
    <td></td><td></td><td></td>
    <td>${options.kind}</td><td>${options.fileType}</td><td>${options.invoice}</td>
    <td>Testkäufer</td><td>DE000000000</td><td>Amazon EU</td><td>DE111111111</td>
    <td>${options.marketplace}</td>
    <td>Sun Nov 01 00:00:00 UTC 2026</td><td>${options.endDate}</td>
    <td></td><td></td><td></td>
    <td><button data-filetype="${options.fileType}" data-invoice="${options.invoice}" data-enddate="${options.endDate}" data-payeeregistrationnumber="DE222222222" data-filtername="${filter}" data-rarid="${rarId}" data-sheddocumentname="${shed}" value="${value}">Anzeigen</button></td>
  </tr>`;
};

const table = (rows: string) => `<!doctype html>
  <html><body>
    <h1>Steuerdokumente</h1>
    <table class="fba-core-data">
      <thead><tr>
        <th></th><th></th><th></th>
        <th>Rechnungsart</th><th>Dateityp der Rechnung</th><th>Rechnungsnummer</th>
        <th>Name des Zahlenden</th><th>Registrierung des Zahlenden</th>
        <th>Name des Lieferanten</th><th>Lieferantenregistrierung</th>
        <th>Marketplace</th><th>Startdatum</th><th>Enddatum</th><th></th><th></th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </body></html>`;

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

async function openFake(invoices = invoicesHtml) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await context.route("https://sellercentral.amazon.de/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/tax/seller-fee-invoices") {
      return route.fulfill({ contentType: "text/html", body: invoices });
    }
    return route.fulfill({ status: 404, body: "not found" });
  });
  return { context, page };
}

/** Antwort wie APIResponse, für die nachgebauten Aufrufe über context.request. */
function answer(status: number, contentType: string, body: string | Uint8Array) {
  const bytes = typeof body === "string" ? new TextEncoder().encode(body) : body;
  return {
    ok: () => status >= 200 && status < 300,
    status: () => status,
    headers: () => ({ "content-type": contentType }),
    json: async () => JSON.parse(String(body)),
    body: async () => Buffer.from(bytes),
  };
}

async function deflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new CompressionStream("deflate");
  const writer = stream.writable.getWriter();
  const input = Uint8Array.from(bytes);
  const writing = (async () => {
    await writer.write(input);
    await writer.close();
  })();
  const buffer = await new Response(stream.readable).arrayBuffer();
  await writing;
  return new Uint8Array(buffer);
}

function concatBytes(parts: (string | Uint8Array)[]): Uint8Array {
  const arrays = parts.map((part) =>
    typeof part === "string" ? new TextEncoder().encode(part) : part,
  );
  const out = new Uint8Array(arrays.reduce((sum, array) => sum + array.length, 0));
  let offset = 0;
  for (const array of arrays) {
    out.set(array, offset);
    offset += array.length;
  }
  return out;
}

/** Ein kleines erfundenes PDF mit einer Totalszeile, als FlateDecode-Stream wie die echten Rechnungen. */
async function fakePdf(line: string): Promise<Uint8Array> {
  const content = `BT\n/F1 10 Tf\n1 0 0 1 40 400 Tm\n(${line})Tj\nET\n`;
  const compressed = await deflate(new TextEncoder().encode(content));
  return concatBytes([
    "%PDF-1.4\n",
    "1 0 obj <</Type/Page/Contents 4 0 R/Resources<</Font<</F1 2 0 R>>>>>> endobj\n",
    "2 0 obj <</Type/Font/Subtype/Type1/BaseFont/Helvetica>> endobj\n",
    `4 0 obj <</Filter/FlateDecode/Length ${compressed.length}>> stream\n`,
    compressed,
    "\nendstream endobj\n%%EOF\n",
  ]);
}

/**
 * `context.request` geht an page.route vorbei; der Abruf mit Sitzung ist deshalb nachgebaut. Seite und
 * Navigation laufen im echten Chromium mit erfundenen Seiten.
 */
function ctxFor(
  page: Page,
  browserCtx: BrowserContext,
  log: (line: string) => void = () => {},
  post?: (payload: Record<string, string>) => unknown,
  pdfs: Map<string, Uint8Array> = new Map(),
) {
  const posts: Record<string, string>[] = [];
  const request = {
    post: async (_url: string, init?: { data?: Record<string, string> }) => {
      const payload = init?.data ?? {};
      posts.push(payload);
      return post
        ? post(payload)
        : answer(
            200,
            "application/json",
            JSON.stringify({
              url: `/documents/download/test/${encodeURIComponent(payload.vatInvoiceNumber ?? "x")}.pdf`,
            }),
          );
    },
    get: async (url: string) => {
      const match = url.match(/\/documents\/download\/test\/([^/]+)\.pdf$/);
      const invoice = match ? decodeURIComponent(match[1]!) : "";
      const pdf = pdfs.get(invoice);
      return url.includes("/documents/download/")
        ? answer(200, "application/pdf", pdf ?? "%PDF-1.4\n%%EOF\n")
        : answer(404, "text/plain", "not found");
    },
  };
  const fakeContext = { request } as unknown as BrowserContext;
  const base = baseContext(recipe, { secrets: {}, log });
  const real = browserContext(base, page, browserCtx);
  const ctx = {
    ...real,
    context: fakeContext,
    fetchFile: async (url: string) => {
      const response = await request.get(url);
      return {
        status: response.status(),
        contentType: response.headers()["content-type"] ?? "",
        bytes: new Uint8Array(await response.body()),
      };
    },
  };
  return { ctx, posts };
}

describe("Amazon Seller Central: Hilfsfunktionen", () => {
  it("liest das Enddatum der Portalspalte als ISO-Datum", () => {
    expect(parsePortalDate("Mon Nov 30 23:00:00 UTC 2026")).toBe("2026-11-30");
    expect(parsePortalDate("Tue Sep 30 22:00:00 UTC 2025")).toBe("2025-09-30");
    expect(parsePortalDate("2026-01-05")).toBe("2026-01-05");
    expect(() => parsePortalDate("irgendwann")).toThrow(/Datum nicht lesbar/);
  });

  it("baut die URL-kodierte Nutzlast mit documentVersionId oder den CtrlP-Feldern", () => {
    const data: SellerFeeInvoiceData = {
      fileType: "PDF",
      invoiceNumber: "DE-TEST-1001",
      endDate: "Mon Nov 30 23:00:00 UTC 2026",
      payeeRegistrationNumber: "DE222222222",
      filterName: "AEU_TEST",
      rarId: "",
      shedDocumentName: "",
      documentVersionId: "urn:alx:ver:test-1",
    };
    expect(invoicePayload(data)).toEqual({
      fileType: "PDF",
      vatInvoiceNumber: "DE-TEST-1001",
      endDate: "Mon%20Nov%2030%2023%3A00%3A00%20UTC%202026",
      payeeRegistrationNumber: "DE222222222",
      filterName: "AEU_TEST",
      documentVersionId: "urn%3Aalx%3Aver%3Atest-1",
    });
    expect(invoicePayload({ ...data, rarId: "rar-1", shedDocumentName: "shed-doc" })).toEqual({
      fileType: "PDF",
      vatInvoiceNumber: "DE-TEST-1001",
      endDate: "Mon%20Nov%2030%2023%3A00%3A00%20UTC%202026",
      payeeRegistrationNumber: "DE222222222",
      filterName: "AEU_TEST",
      rarId: "rar-1",
      shedDocumentName: "shed-doc",
    });
  });

  it("liest Betrag und Währung aus PDF-Text und dreht Gutschriften ins Negative", async () => {
    const invoice = await fakePdf("Gesamtsumme EUR 52.40 EUR 9.96 EUR 62.36");
    expect(await extractPdfTotal(invoice)).toEqual({ total: 6236, currency: "EUR" });
    const credit = await fakePdf("Total -GBP 0.33 -GBP 0.06 -GBP 0.39");
    expect(await extractPdfTotal(credit, true)).toEqual({ total: -39, currency: "GBP" });
    expect(parsePdfTotal(["GESAMT: EUR 17,57"], false)).toEqual({
      total: 1757,
      currency: "EUR",
    });
    expect(parsePdfTotal(["Totali EUR 1.17 EUR 0.00 EUR 1.17"], false)).toEqual({
      total: 117,
      currency: "EUR",
    });
    expect(parsePdfTotal(["Totaal EUR 1.234,56"], false)).toEqual({
      total: 123456,
      currency: "EUR",
    });
    expect(parsePdfTotal(["Łączna PLN 1.58 PLN 0.30 PLN 1.88"], false)).toEqual({
      total: 188,
      currency: "PLN",
    });
    expect(parsePdfTotal(["Łączna -PLN 1.58 -PLN 0.30 -PLN 1.88"], true)).toEqual({
      total: -188,
      currency: "PLN",
    });
    expect(parsePdfTotal(["Totalt SEK 1 234,56 SEK 234,56 SEK 1 469,12"], false)).toEqual({
      total: 146912,
      currency: "SEK",
    });
    expect(parsePdfTotal(["Att betala SEK 99,50"], false)).toEqual({
      total: 9950,
      currency: "SEK",
    });
    expect(parsePdfTotal(["Total EUR 1.5"], false)).toEqual({
      total: 150,
      currency: "EUR",
    });
    expect(parsePdfTotal(["ohne Gesamtsumme"], false)).toBeNull();
  });
});

describe("Rezept amazon-seller-central-de im Browser", () => {
  it("liest nur PDF-Zeilen, filtert nach dem Stichtag und zeigt Beträge aus dem PDF", async () => {
    const { context, page } = await openFake();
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
    const { context, page } = await openFake();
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
    const { context, page } = await openFake();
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

  it("liefert eine ausdrücklich leere Liste als leer", async () => {
    const { context, page } = await openFake(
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
    const { context, page } = await openFake(broken);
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
    const { context, page } = await openFake(broken);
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
