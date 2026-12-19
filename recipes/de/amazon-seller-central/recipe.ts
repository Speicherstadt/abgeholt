/**
 * Amazon Seller Central: Rechnungen über Verkaufsgebühren aus Finanzen › Steuerdokumente ›
 * Rechnungen über Verkaufsgebühren als PDF, einschließlich der dort gelisteten Gutschriften.
 * Zu jeder Rechnung führt die Seite meist zusätzlich eine CSV-Aufschlüsselung; das Rezept nimmt
 * nur die PDF-Zeile. Die Liste zeigt keine Beträge, deshalb liest das Rezept Betrag und Währung
 * aus dem PDF. Für die Steuerdokumente gibt es ohne SP-API-Zugang keine passende API.
 */
import type { BrowserContextForRecipe, InvoiceRef } from "../../../src/recipe/contract.ts";
import { defineBrowserRecipe, LoginRequiredError } from "../../../src/recipe/contract.ts";

const BASE = "https://sellercentral.amazon.de";
const INVOICES = `${BASE}/tax/seller-fee-invoices`;
const VIEW_INVOICE = `${BASE}/tax/view-seller-fee-invoice-execute`;
const MAX_LOAD_MORE_PAGES = 50;
const AMOUNT_CHUNK = 4;

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

type Page = BrowserContextForRecipe["page"];
type Step = BrowserContextForRecipe["step"];
type FetchFile = BrowserContextForRecipe["fetchFile"];
type RequestContext = BrowserContextForRecipe["context"];

/** Was der Download-Aufruf des Portals braucht; bleibt in der App. */
export interface SellerFeeInvoiceData {
  fileType: string;
  invoiceNumber: string;
  endDate: string;
  payeeRegistrationNumber: string;
  filterName: string;
  rarId: string;
  shedDocumentName: string;
  documentVersionId: string;
}

export interface SellerFeeRow extends SellerFeeInvoiceData {
  kind: string;
  marketplace: string;
}

interface InvoiceAmount {
  total: number;
  currency: string;
}

interface PdfTextRun {
  x: number;
  y: number;
  text: string;
}

interface PdfCMap {
  width: number;
  map: Map<number, string>;
}

interface PdfPage {
  num: number;
  contents: number[];
  fonts: Map<string, number>;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** „Mon Nov 30 23:00:00 UTC 2026“ → „2026-11-30“; die Zeitzone ist in den beobachteten Zeilen UTC. */
export function parsePortalDate(text: string): string {
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return text;
  const m = text.match(
    /^[A-Za-z]{3}\s+([A-Za-z]{3})\s+(\d{1,2})\s+\d{2}:\d{2}:\d{2}(?:\s+[A-Za-z]{2,5})?\s+(\d{4})$/,
  );
  const month = m ? MONTHS[m[1]!.toLowerCase()] : undefined;
  if (!m || !month) throw new Error(`Datum nicht lesbar: ${text}`);
  return `${m[3]}-${pad2(month)}-${pad2(Number(m[2]))}`;
}

/** Der Portal-Aufruf erwartet dieselben URL-kodierten Werte, die seine eigene Schaltfläche sendet. */
export function invoicePayload(data: SellerFeeInvoiceData): Record<string, string> {
  const enc = encodeURIComponent;
  const payload: Record<string, string> = {
    fileType: enc(data.fileType),
    vatInvoiceNumber: enc(data.invoiceNumber),
    endDate: enc(data.endDate),
    payeeRegistrationNumber: enc(data.payeeRegistrationNumber),
    filterName: enc(data.filterName),
  };
  const ctrlp =
    data.rarId !== "" &&
    data.shedDocumentName !== "" &&
    data.rarId !== "null" &&
    data.shedDocumentName !== "null";
  if (ctrlp) {
    payload.rarId = enc(data.rarId);
    payload.shedDocumentName = enc(data.shedDocumentName);
  } else {
    payload.documentVersionId = enc(data.documentVersionId);
  }
  return payload;
}

function latin1(bytes: Uint8Array): string {
  const chunkSize = 8192;
  return Array.from({ length: Math.ceil(bytes.length / chunkSize) }, (_, i) =>
    String.fromCharCode(...bytes.subarray(i * chunkSize, (i + 1) * chunkSize)),
  ).join("");
}

function latin1Bytes(text: string): Uint8Array {
  return Uint8Array.from(text, (char) => char.charCodeAt(0) & 0xff);
}

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new DecompressionStream("deflate");
  const writer = stream.writable.getWriter();
  const input = Uint8Array.from(bytes);
  const writing = (async () => {
    await writer.write(input);
    await writer.close();
  })();
  // Schon hier behandeln, sonst beendet eine abgelehnte Schreib-Promise den Prozess vor dem await
  writing.catch(() => {});
  const buffer = await new Response(stream.readable).arrayBuffer();
  await writing;
  return new Uint8Array(buffer);
}

function parsePdfObjects(text: string): Map<number, string> {
  const starts = [...text.matchAll(/(?:^|[\r\n])(\d+)\s+0\s+obj\b/g)];
  return new Map(
    starts.map((match) => {
      const start = (match.index ?? 0) + match[0].length;
      const end = text.indexOf("endobj", start);
      return [Number(match[1]), text.slice(start, end < 0 ? text.length : end)] as const;
    }),
  );
}

function pdfStreamBytes(body: string): Uint8Array | null {
  const at = body.search(/\bstream\r?\n/);
  if (at < 0) return null;
  const dict = body.slice(0, at);
  const start = body.indexOf("\n", at) + 1;
  const lengthRef = dict.match(/\/Length\s+(\d+)(?:\s+(\d+)\s+R)?/);
  const length = lengthRef && !lengthRef[2] ? Number(lengthRef[1]) : NaN;
  if (Number.isFinite(length) && length >= 0) {
    return latin1Bytes(body.slice(start, start + length));
  }
  const end = body.indexOf("endstream", start);
  if (start <= 0 || end < start) return null;
  return latin1Bytes(body.slice(start, end).replace(/\r?\n$/, ""));
}

/** Liest einen Stream als Latin-1-Text; deflate-komprimierte Ströme werden einmal entpackt. */
function pdfStreamReader(objects: Map<number, string>) {
  const cache = new Map<number, Promise<string | null>>();
  return (num: number): Promise<string | null> => {
    const cached = cache.get(num);
    if (cached) return cached;
    const body = objects.get(num);
    const streamAt = body?.search(/\bstream\r?\n/) ?? -1;
    const promise =
      body === undefined || streamAt < 0
        ? Promise.resolve(null)
        : (async () => {
            const raw = pdfStreamBytes(body);
            if (!raw) return null;
            const dict = body.slice(0, streamAt);
            const decoded = /\/FlateDecode/.test(dict) ? await inflate(raw) : raw;
            return latin1(decoded);
          })();
    cache.set(num, promise);
    return promise;
  };
}

function unicodeHex(hex: string): string {
  return Array.from({ length: Math.floor(hex.length / 4) }, (_, i) =>
    String.fromCharCode(parseInt(hex.slice(i * 4, i * 4 + 4), 16)),
  ).join("");
}

function parseToUnicode(text: string): PdfCMap {
  const space = text.match(/begincodespacerange\s*<([0-9a-fA-F]+)>/);
  const width = space ? space[1]!.length / 2 : 2;
  const map = new Map<number, string>();
  for (const block of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const pair of block[1]!.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
      map.set(parseInt(pair[1]!, 16), unicodeHex(pair[2]!));
    }
  }
  for (const block of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    const ranges = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(?:<([0-9a-fA-F]+)>|\[([^\]]*)\])/g;
    for (const range of block[1]!.matchAll(ranges)) {
      const start = parseInt(range[1]!, 16);
      const end = parseInt(range[2]!, 16);
      if (range[4]) {
        const items = [...range[4].matchAll(/<([0-9a-fA-F]+)>/g)].map((item) => item[1]!);
        for (const [i, item] of items.entries()) map.set(start + i, unicodeHex(item));
        continue;
      }
      const dst = range[3]!;
      const prefix = dst.slice(0, -4);
      const last = parseInt(dst.slice(-4), 16);
      for (const i of Array.from({ length: end - start + 1 }, (_, index) => index)) {
        const hex = (last + i).toString(16).padStart(4, "0");
        map.set(start + i, unicodeHex(prefix + hex));
      }
    }
  }
  return { width, map };
}

async function pdfFontCMap(
  objects: Map<number, string>,
  readStream: (num: number) => Promise<string | null>,
  fontNum: number,
): Promise<PdfCMap | null> {
  const ref = objects.get(fontNum)?.match(/\/ToUnicode\s+(\d+)\s+0\s+R/)?.[1];
  if (!ref) return null;
  const cmap = await readStream(Number(ref));
  return cmap ? parseToUnicode(cmap) : null;
}

function pdfPages(objects: Map<number, string>): PdfPage[] {
  const pages = [...objects]
    .filter(([, body]) => /\/Type\s*\/Page\b/.test(body) && !/\/Type\s*\/Pages\b/.test(body))
    .map(([num, body]) => {
      const array = body.match(/\/Contents\s*\[([^\]]*)\]/);
      const single = body.match(/\/Contents\s+(\d+)\s+0\s+R/);
      const contents = array
        ? [...array[1]!.matchAll(/(\d+)\s+0\s+R/g)].map((m) => Number(m[1]))
        : single
          ? [Number(single[1])]
          : [];
      const fontBlock = body.match(/\/Font\s*<<([\s\S]*?)>>/)?.[1] ?? "";
      const fonts = new Map<string, number>(
        [...fontBlock.matchAll(/\/([A-Za-z0-9]+)\s+(\d+)\s+0\s+R/g)].map((m) => [
          m[1]!,
          Number(m[2]),
        ]),
      );
      return { num, contents, fonts };
    })
    .filter((page) => page.contents.length > 0)
    .sort((a, b) => a.num - b.num);
  if (pages.length > 0) return pages;
  return [...objects]
    .filter(([, body]) => /\bstream\r?\n/.test(body))
    .map(([num]) => ({ num, contents: [num], fonts: new Map<string, number>() }));
}

function unescapePdfString(raw: string): string {
  return raw.replace(/\\([0-7]{1,3}|\r\n?|\n|[\s\S])/g, (_, esc: string) => {
    if (/^[0-7]/.test(esc)) return String.fromCharCode(parseInt(esc, 8) & 0xff);
    if (esc === "n") return "\n";
    if (esc === "r") return "\r";
    if (esc === "t") return "\t";
    if (esc === "b") return "\b";
    if (esc === "f") return "\f";
    if (esc === "\r" || esc === "\n" || esc === "\r\n") return "";
    return esc;
  });
}

interface PdfStringToken {
  value: string;
  end: number;
}

function readPdfString(content: string, start: number): PdfStringToken | null {
  const rest = content.slice(start);
  const offset = rest.search(/\S/);
  if (offset < 0) return null;
  const index = start + offset;
  if (content[index] === "(") {
    const match = content.slice(index).match(/^\((?:\\(?:[0-7]{1,3}|[\s\S])|[^()\\])*\)/);
    if (!match) return null;
    return {
      value: unescapePdfString(match[0].slice(1, -1)),
      end: index + match[0].length,
    };
  }
  if (content[index] === "<" && content[index + 1] !== "<") {
    const close = content.indexOf(">", index + 1);
    if (close < 0) return null;
    const hex = content.slice(index + 1, close).replace(/\s+/g, "");
    const even = hex.length % 2 === 1 ? `${hex}0` : hex;
    const value = Array.from({ length: Math.floor(even.length / 2) }, (_, i) =>
      String.fromCharCode(parseInt(even.slice(i * 2, i * 2 + 2), 16)),
    ).join("");
    return { value, end: close + 1 };
  }
  return null;
}

function decodePdfString(value: string, cmap: PdfCMap | null): string {
  if (!cmap) {
    try {
      return new TextDecoder("windows-1252").decode(latin1Bytes(value));
    } catch {
      return value;
    }
  }
  const count = Math.floor(value.length / cmap.width);
  return Array.from({ length: count }, (_, i) => {
    const code = Array.from(
      { length: cmap.width },
      (_, k) => value.charCodeAt(i * cmap.width + k) & 0xff,
    ).reduce((acc, byte) => (acc << 8) | byte, 0);
    return cmap.map.get(code) ?? "";
  }).join("");
}

const TEXT_RUN =
  /BT\s*\/([A-Za-z0-9]+)\s+([\d.]+)\s+Tf\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+Tm\s*/g;

function contentRuns(content: string, fonts: Map<string, PdfCMap | null>): PdfTextRun[] {
  return [...content.matchAll(TEXT_RUN)].flatMap((match) => {
    const token = readPdfString(content, (match.index ?? 0) + match[0].length);
    if (!token || !/^\s*Tj\b/.test(content.slice(token.end))) return [];
    const text = decodePdfString(token.value, fonts.get(match[1]!) ?? null);
    if (text.trim() === "") return [];
    return [{ x: Number(match[7]), y: Number(match[8]), text }];
  });
}

function groupTextLines(runs: PdfTextRun[]): string[] {
  const sorted = [...runs].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = sorted.reduce<{ y: number; runs: PdfTextRun[] }[]>((acc, run) => {
    const line = acc.find((candidate) => Math.abs(candidate.y - run.y) < 2.5);
    if (line) line.runs.push(run);
    else acc.push({ y: run.y, runs: [run] });
    return acc;
  }, []);
  return lines
    .sort((a, b) => b.y - a.y)
    .map((line) =>
      line.runs
        .sort((a, b) => a.x - b.x)
        .map((run) => run.text)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim(),
    );
}

const TOTAL_LABEL =
  /^(?:Total|Totali|Totale|TOTALE|Gesamtsumme|Gesamt|GESAMT|Totaal|Totalt|Totalsumma|Razem|Łącznie|Łączna|Suma|Summa|Att betala|Belopp|Do zapłaty)\b/i;
const AMOUNT =
  /(-?)([A-Z]{3})\s*(-?)(\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d{1,2})?|\d[\d.,]*\d|\d)/g;

function parseDecimalCents(text: string, negative: boolean): number {
  const digits = text.replace(/^-/, "");
  const lastSep = Math.max(digits.lastIndexOf(","), digits.lastIndexOf("."));
  const decimal = lastSep >= 0 && digits.length - lastSep - 1 <= 2 ? lastSep : -1;
  const whole = (decimal >= 0 ? digits.slice(0, decimal) : digits).replace(/[.,\s]/g, "");
  const fraction = decimal >= 0 ? digits.slice(decimal + 1) : "00";
  const cents = Number(whole || "0") * 100 + Number(fraction.padEnd(2, "0").slice(0, 2));
  return negative ? -cents : cents;
}

export function parsePdfTotal(
  lines: string[],
  creditNote: boolean,
): { total: number; currency: string } | null {
  for (const line of lines) {
    if (!TOTAL_LABEL.test(line)) continue;
    const last = [...line.matchAll(AMOUNT)].at(-1);
    if (!last) continue;
    const negative = last[1] === "-" || last[3] === "-";
    const amount = parseDecimalCents(last[4]!.replace(/^-/, ""), negative);
    return {
      total: creditNote ? -Math.abs(amount) : amount,
      currency: last[2]!,
    };
  }
  return null;
}

export async function extractPdfTotal(
  bytes: Uint8Array,
  creditNote = false,
): Promise<{ total: number; currency: string } | null> {
  const objects = parsePdfObjects(latin1(bytes));
  const readStream = pdfStreamReader(objects);
  const cmaps = new Map<number, Promise<PdfCMap | null>>();
  const cmapFor = (fontNum: number) => {
    const cached = cmaps.get(fontNum);
    if (cached) return cached;
    const promise = pdfFontCMap(objects, readStream, fontNum);
    cmaps.set(fontNum, promise);
    return promise;
  };
  for (const page of pdfPages(objects)) {
    const fonts = new Map(
      await Promise.all(
        [...page.fonts].map(async ([alias, fontNum]) => [alias, await cmapFor(fontNum)] as const),
      ),
    );
    const runs: PdfTextRun[] = [];
    for (const contentNum of page.contents) {
      const content = await readStream(contentNum);
      if (content) runs.push(...contentRuns(content, fonts));
    }
    const total = parsePdfTotal(groupTextLines(runs), creditNote);
    if (total) return total;
  }
  return null;
}

function invoiceData(row: SellerFeeRow): SellerFeeInvoiceData {
  return {
    fileType: row.fileType,
    invoiceNumber: row.invoiceNumber,
    endDate: row.endDate,
    payeeRegistrationNumber: row.payeeRegistrationNumber,
    filterName: row.filterName,
    rarId: row.rarId,
    shedDocumentName: row.shedDocumentName,
    documentVersionId: row.documentVersionId,
  };
}

function toInvoice(row: SellerFeeRow, amount: InvoiceAmount | null): InvoiceRef {
  if (!row.invoiceNumber) throw new Error("Rechnung ohne Nummer");
  const date = parsePortalDate(row.endDate);
  const kind = row.kind || "Verkaufsgebühr";
  const marketplace = row.marketplace ? ` (${row.marketplace})` : "";
  const money =
    amount === null
      ? {}
      : {
          total: amount.total,
          ...(amount.currency === "EUR" ? {} : { currency: amount.currency }),
        };
  return {
    id: row.invoiceNumber,
    date,
    ...money,
    title: `Amazon ${kind}${marketplace}`,
    data: invoiceData(row),
  };
}

function checkInvoicePage(page: Page): void {
  const path = new URL(page.url()).pathname;
  if (path === "/tax/seller-fee-invoices") return;
  if (path.startsWith("/ap/") || /signin|login|account-switcher/i.test(path)) {
    throw new LoginRequiredError("Sitzung abgelaufen oder Marktplatz nicht gewählt");
  }
  throw new Error(`Unerwartete Seite ${path}`);
}

async function hasRowsBeforeSince(page: Page, since: string): Promise<boolean> {
  const endDates = await page.locator("table tbody tr").evaluateAll((rows) =>
    rows.flatMap((row) => {
      const button = row.querySelector('button[data-filetype="PDF"]') as HTMLButtonElement | null;
      const endDate = button?.dataset.enddate;
      return endDate ? [endDate] : [];
    }),
  );
  return endDates.some((text) => parsePortalDate(text) < since);
}

async function loadAllPages(page: Page, step: Step, since: string): Promise<void> {
  const button = page.locator("#load_more_invoices_button");
  for (const _ of Array.from({ length: MAX_LOAD_MORE_PAGES })) {
    if (!(await button.isVisible().catch(() => false))) return;
    // Die Liste kommt neueste zuerst: liegt eine Zeile vor since, liegen ältere Seiten ganz davor.
    if (await hasRowsBeforeSince(page, since)) return;
    const before = await page.locator("table tbody tr").count();
    await step("Weitere Rechnungen laden", async () => {
      await button.click();
      await page.waitForFunction(
        (previous) => document.querySelectorAll("table tbody tr").length > previous,
        before,
        { timeout: 20_000 },
      );
    });
  }
  if (await button.isVisible().catch(() => false)) throw new Error("Zu viele Seiten Rechnungen");
}

function readTable(page: Page): Promise<SellerFeeRow[]> {
  return page
    .getByRole("table")
    .first()
    .evaluate((table) => {
      const source = table as HTMLTableElement;
      const headers = [...source.querySelectorAll("thead th")].map((th) =>
        (th.textContent ?? "").trim(),
      );
      const column = (label: string) => headers.indexOf(label);
      const cellText = (row: HTMLTableRowElement, label: string) => {
        const index = column(label);
        return index >= 0 ? (row.cells[index]?.textContent ?? "").trim() : "";
      };
      return [...source.querySelectorAll("tbody tr")].flatMap((row) => {
        const tr = row as HTMLTableRowElement;
        const button = tr.querySelector('button[data-filetype="PDF"]') as HTMLButtonElement | null;
        if (!button) return [];
        const data = button.dataset;
        return [
          {
            kind: cellText(tr, "Rechnungsart"),
            marketplace: cellText(tr, "Marketplace"),
            fileType: data.filetype ?? "PDF",
            invoiceNumber: data.invoice ?? cellText(tr, "Rechnungsnummer"),
            endDate: data.enddate ?? cellText(tr, "Enddatum"),
            payeeRegistrationNumber: data.payeeregistrationnumber ?? "",
            filterName: data.filtername ?? "",
            rarId: data.rarid ?? "",
            shedDocumentName: data.sheddocumentname ?? "",
            documentVersionId: button.value,
          } satisfies SellerFeeRow,
        ];
      });
    });
}

async function invoiceDownloadUrl(
  context: RequestContext,
  data: SellerFeeInvoiceData,
): Promise<string> {
  const response = await context.request.post(VIEW_INVOICE, {
    data: invoicePayload(data),
    headers: { "content-type": "application/json" },
  });
  const status = response.status();
  if (status === 401 || status === 403) throw new LoginRequiredError("Sitzung abgelaufen");
  if (!response.ok()) throw new Error(`Portal antwortet mit HTTP ${status}`);
  const contentType = response.headers()["content-type"] ?? "";
  if (!contentType.includes("application/json")) {
    throw new LoginRequiredError("Sitzung abgelaufen");
  }
  const body = (await response.json().catch(() => null)) as { url?: unknown } | null;
  if (!body || typeof body.url !== "string" || body.url === "") {
    throw new Error("Keine Download-Adresse erhalten");
  }
  return new URL(body.url, BASE).toString();
}

async function amountForRow(
  context: RequestContext,
  fetchFile: FetchFile,
  row: SellerFeeRow,
): Promise<InvoiceAmount | null> {
  const url = await invoiceDownloadUrl(context, invoiceData(row));
  const file = await fetchFile(url);
  if (file.status === 401 || file.status === 403) {
    throw new LoginRequiredError("Sitzung abgelaufen");
  }
  if (file.status !== 200) return null;
  if (/text\/html/i.test(file.contentType)) {
    throw new LoginRequiredError("Sitzung abgelaufen");
  }
  return extractPdfTotal(file.bytes, /credit note|gutschrift/i.test(row.kind));
}

async function buildInvoice(
  context: RequestContext,
  fetchFile: FetchFile,
  row: SellerFeeRow,
): Promise<InvoiceRef> {
  const amount = await amountForRow(context, fetchFile, row).catch((error: unknown) => {
    if (error instanceof LoginRequiredError) throw error;
    return null;
  });
  return toInvoice(row, amount);
}

async function collectInvoices(
  context: RequestContext,
  fetchFile: FetchFile,
  rows: SellerFeeRow[],
): Promise<InvoiceRef[]> {
  const invoices: InvoiceRef[] = [];
  const chunks = Array.from({ length: Math.ceil(rows.length / AMOUNT_CHUNK) }, (_, i) =>
    rows.slice(i * AMOUNT_CHUNK, (i + 1) * AMOUNT_CHUNK),
  );
  for (const chunk of chunks) {
    invoices.push(
      ...(await Promise.all(chunk.map((row) => buildInvoice(context, fetchFile, row)))),
    );
  }
  return invoices;
}

export default defineBrowserRecipe({
  id: "amazon-seller-central-de",
  name: "Amazon Seller Central",
  version: "1.0.0",
  loginUrl: INVOICES,
  hosts: ["sellercentral.amazon.de"],

  async isLoggedIn({ page }) {
    await page.goto(INVOICES, { waitUntil: "domcontentloaded" });
    if (new URL(page.url()).pathname !== "/tax/seller-fee-invoices") return false;
    await page
      .getByRole("heading", { name: "Steuerdokumente" })
      .waitFor({ timeout: 15_000 })
      .catch(() => {});
    return (await page.getByRole("heading", { name: "Steuerdokumente" }).count()) > 0;
  },

  async listInvoices({ page, step, context, fetchFile }, { since }) {
    await step("Rechnungsliste öffnen", async () => {
      await page.goto(INVOICES, { waitUntil: "domcontentloaded" });
      checkInvoicePage(page);
    });
    const rows = await step("Rechnungen lesen", async () => {
      await page.getByRole("heading", { name: "Steuerdokumente" }).waitFor({ timeout: 20_000 });
      const table = page.getByRole("table").first();
      const hasTable = await table
        .waitFor({ state: "attached", timeout: 10_000 })
        .then(() => true)
        .catch(() => false);
      if (!hasTable) {
        if ((await page.getByText(/keine .*rechnungen/i).count()) > 0) return [];
        throw new Error("Rechnungsliste nicht gefunden");
      }
      await loadAllPages(page, step, since);
      const all = await readTable(page);
      return all.filter((row) => parsePortalDate(row.endDate) >= since);
    });
    return step("Beträge aus PDFs lesen", () => collectInvoices(context, fetchFile, rows));
  },

  async download({ context, fetchFile, step }, invoice) {
    const data = invoice.data as SellerFeeInvoiceData;
    const url = await step("Rechnung anfordern", () => invoiceDownloadUrl(context, data));
    const file = await step("PDF herunterladen", async () => {
      const file = await fetchFile(url);
      if (file.status === 401 || file.status === 403) {
        throw new LoginRequiredError("Sitzung abgelaufen");
      }
      if (file.status !== 200) throw new Error(`HTTP ${file.status}`);
      if (/text\/html/i.test(file.contentType)) {
        throw new LoginRequiredError("Sitzung abgelaufen");
      }
      return file;
    });
    const safeId = invoice.id.replace(/[^\w.-]/g, "-");
    return { bytes: file.bytes, filename: `amazon-seller-central-${safeId}.pdf` };
  },
});
