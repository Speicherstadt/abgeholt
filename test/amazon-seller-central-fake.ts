/**
 * Erfundene Seiten und PDFs für die Tests des Rezepts amazon-seller-central-de. Keine echten Daten.
 */
import type { Browser, BrowserContext, Page } from "playwright";
import recipe from "../recipes/de/amazon-seller-central/recipe.ts";
import { baseContext, browserContext } from "../src/recipe/execute.ts";

/**
 * Nachgebaut nach dem DOM der Seite /tax/seller-fee-invoices (Steuerdokumente › Rechnungen über
 * Verkaufsgebühren): 15 Kopfzellen, je PDF-Zeile 17 Zellen (drei versteckte, zehn beschriftete,
 * drei versteckte, eine Aktion). Der Knopf trägt die data-Attribute der Portalschaltfläche und
 * value=documentVersionId. Die beobachteten Enddaten haben die Form „Mon Nov 30 23:00:00 UTC 2026“.
 */
export function row(options: {
  kind: string;
  marketplace: string;
  fileType: "PDF" | "CSV";
  invoice: string;
  endDate: string;
  filter?: string;
  value?: string;
  rarId?: string;
  shedDocumentName?: string;
}) {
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
}

function tableWith(rows: string, extra = "") {
  return `<!doctype html>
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
      <tbody id="invoice-rows">${rows}</tbody>
    </table>
    ${extra}
  </body></html>`;
}

export const table = (rows: string) => tableWith(rows);

export function pagedTable(initialRows: string, morePages: string[]) {
  const pages = JSON.stringify(morePages);
  const script = `<button id="load_more_invoices_button" type="button">Weitere laden</button>
    <script>
      const pages = ${pages};
      const button = document.getElementById("load_more_invoices_button");
      button.addEventListener("click", () => {
        const next = pages.shift();
        if (next) document.getElementById("invoice-rows").insertAdjacentHTML("beforeend", next);
        if (pages.length === 0) button.remove();
      });
    </script>`;
  return tableWith(initialRows, script);
}

export async function openFake(browser: Browser, invoices: string) {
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

export async function openLoginRedirect(browser: Browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await context.route("https://sellercentral.amazon.de/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/tax/seller-fee-invoices") {
      return route.fulfill({
        status: 302,
        headers: { location: "/ap/signin?return_to=%2Ftax%2Fseller-fee-invoices" },
      });
    }
    return route.fulfill({ contentType: "text/html", body: "<h1>Anmelden</h1>" });
  });
  return { context, page };
}

/** Antwort wie APIResponse, für die nachgebauten Aufrufe über context.request. */
export function answer(status: number, contentType: string, body: string | Uint8Array) {
  const bytes = typeof body === "string" ? new TextEncoder().encode(body) : body;
  return {
    ok: () => status >= 200 && status < 300,
    status: () => status,
    headers: () => ({ "content-type": contentType }),
    json: async () => JSON.parse(String(body)),
    body: async () => Buffer.from(bytes),
  };
}

export type FakeResponse = ReturnType<typeof answer>;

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
export async function fakePdf(line: string): Promise<Uint8Array> {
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

/** Ein erfundenes PDF mit Type0-Font, ToUnicode-CMap und einer als Hex-String kodierten Totalszeile. */
export async function fakeCmapPdf(text: string): Promise<Uint8Array> {
  const chars = [...new Set(text)];
  const pairs = chars
    .map((char) => {
      const hex = char.charCodeAt(0).toString(16).padStart(4, "0");
      return `<${hex}><${hex}>`;
    })
    .join("\n");
  const cmap = `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<0000><FFFF>
endcodespacerange
${chars.length} beginbfchar
${pairs}
endbfchar
endcmap
CMapName currentdict /CMap defineresource pop
end
end
`;
  const encoded = [...text]
    .map((char) => char.charCodeAt(0).toString(16).padStart(4, "0"))
    .join("");
  const content = `BT\n/F1 10 Tf\n1 0 0 1 40 400 Tm\n<${encoded}>Tj\nET\n`;
  const compressed = await deflate(new TextEncoder().encode(content));
  const cmapBytes = new TextEncoder().encode(cmap);
  return concatBytes([
    "%PDF-1.4\n",
    "1 0 obj <</Type/Page/Contents 5 0 R/Resources<</Font<</F1 2 0 R>>>>>> endobj\n",
    "2 0 obj <</Type/Font/Subtype/Type0/BaseFont/Test/ToUnicode 3 0 R>> endobj\n",
    `3 0 obj <</Length ${cmapBytes.length}>> stream\n`,
    cmapBytes,
    "\nendstream endobj\n",
    `5 0 obj <</Filter/FlateDecode/Length ${compressed.length}>> stream\n`,
    compressed,
    "\nendstream endobj\n%%EOF\n",
  ]);
}

/**
 * `context.request` geht an page.route vorbei; der Abruf mit Sitzung ist deshalb nachgebaut. Seite und
 * Navigation laufen im echten Chromium mit erfundenen Seiten.
 */
export function ctxFor(
  page: Page,
  browserCtx: BrowserContext,
  log: (line: string) => void = () => {},
  post?: (payload: Record<string, string>) => FakeResponse,
  pdfs: Map<string, Uint8Array> = new Map(),
  get?: (url: string) => FakeResponse,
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
      if (get) return get(url);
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
