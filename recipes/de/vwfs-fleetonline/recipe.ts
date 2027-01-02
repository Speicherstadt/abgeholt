/**
 * VWFS FleetOnline: Rechnungen aus der Postbox des Fuhrparkportals von Volkswagen Financial
 * Services (fleetonline.vwfs.com › Postbox). Die Liste kommt aus `PostBox/GetDocuments` (POST mit
 * Zeitraum in der Adresse und Seitenangaben im Inhalt, dazu der Kopf `XSRF-TOKEN` aus
 * `api/AntiForgery`), das PDF aus `api/DocumentDownload?documentId=<UekaId>`.
 */
import type { Page } from "playwright";
import type { BrowserContextForRecipe, InvoiceRef } from "../../../src/recipe/contract.ts";
import { defineBrowserRecipe, LoginRequiredError } from "../../../src/recipe/contract.ts";

const BASE = "https://fleetonline.vwfs.com";
const API = `${BASE}/FleetOnline.Web.Api/api`;
const COCKPIT = `${BASE}/FleetOnline/cockpit`;
const PAGE_SIZE = 100;
const MAX_PAGES = 50;

/** Dokumententypen der Postbox; `kind` haben nur Dokumente, die keine Belege sind */
const TYPES: Record<string, { label: string; credit?: true; kind?: string }> = {
  DOCUMENTTYPE_INVOICE: { label: "Rechnung" },
  DOCUMENTTYPE_DEBITMEMO: { label: "Belastungsanzeige" },
  DOCUMENTTYPE_OPERATINGBILLCOST: { label: "Betriebskostenabrechnung" },
  DOCUMENTTYPE_CREDITNOTE: { label: "Gutschrift", credit: true },
  DOCUMENTTYPE_PAYMENTREMINDER: { label: "Zahlungserinnerung", kind: "payment-reminder" },
};

interface PostboxItem {
  DocumentDate?: string | null;
  DocumentType?: string | null;
  DocumentNumber?: string | null;
  Amount?: number | null;
  UekaId?: string | null;
}

interface PostboxPage {
  TotalCount?: number;
  Items?: PostboxItem[];
}

interface ApiResult {
  status: number;
  json: unknown;
}

/** GET oder POST an die Portal-API aus der Seite heraus; POST mit XSRF-Token wie die Seite */
async function callApi(page: Page, url: string, body?: unknown): Promise<ApiResult> {
  return page.evaluate(
    async ({ u, b, api }) => {
      const headers: Record<string, string> = { Accept: "application/json" };
      if (b !== undefined) {
        const t = await fetch(`${api}/AntiForgery`, { headers, credentials: "include" });
        const anti = t.ok ? ((await t.json()) as { AntiForgeryToken?: string }) : {};
        headers["Content-Type"] = "application/json";
        headers["XSRF-TOKEN"] = anti.AntiForgeryToken ?? "";
      }
      const r = await fetch(u, {
        method: b === undefined ? "GET" : "POST",
        headers,
        credentials: "include",
        body: b === undefined ? undefined : JSON.stringify(b),
      });
      // Leer oder kein JSON (etwa eine HTML-Seite): null
      return { status: r.status, json: (await r.json().catch(() => null)) as unknown };
    },
    { u: url, b: body, api: API },
  );
}

/** Eine Seite der Postbox im Zeitraum, neueste zuerst (ohne `WasSorted`: damit antwortet sie 500) */
async function fetchPostboxPage(page: Page, since: string, pageNo: number): Promise<PostboxPage> {
  const start = new Date(`${since}T00:00:00.000Z`).toISOString();
  const end = new Date(Date.now() + 86_400_000).toISOString();
  const url =
    `${API}/PostBox/GetDocuments?startDate=${encodeURIComponent(start)}` +
    `&endDate=${encodeURIComponent(end)}`;
  const r = await callApi(page, url, {
    SortColumn: "DocumentDate",
    SortDirection: "Descending",
    Page: pageNo,
    PageSize: PAGE_SIZE,
    Filters: [],
  });
  if (r.status === 401 || r.status === 403) throw new LoginRequiredError("Sitzung abgelaufen");
  const data = r.json as PostboxPage | null;
  if (r.status !== 200 || !data || !Array.isArray(data.Items))
    throw new Error(`Postbox: HTTP ${r.status}, Antwort ohne Dokumentliste`);
  return data;
}

/**
 * Alle Seiten ab `pageNo`, bis `TotalCount` erreicht oder eine Seite leer ist: Das Portal darf je Seite weniger
 * liefern als verlangt oder die Gesamtzahl weglassen.
 */
async function readPages(
  { page, step }: Pick<BrowserContextForRecipe, "page" | "step">,
  since: string,
  pageNo = 1,
  done: PostboxItem[] = [],
): Promise<PostboxItem[]> {
  const data = await step(`Postbox lesen (Seite ${pageNo})`, () => {
    if (pageNo > MAX_PAGES) throw new Error(`Mehr als ${MAX_PAGES} Seiten`);
    return fetchPostboxPage(page, since, pageNo);
  });
  const items = data.Items ?? [];
  const all = [...done, ...items];
  if (items.length === 0 || all.length >= (data.TotalCount ?? Number.POSITIVE_INFINITY)) return all;
  return readPages({ page, step }, since, pageNo + 1, all);
}

/** Ein Eintrag der Postbox als InvoiceRef; Fehler, wenn Pflichtangaben fehlen */
function toInvoice(item: PostboxItem, since: string): InvoiceRef | null {
  const date = item.DocumentDate?.slice(0, 10) ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Dokument ohne lesbares Datum");
  if (date < since) return null;
  if (!item.UekaId) throw new Error(`Dokument vom ${date} ohne Download-Kennung`);
  const type = TYPES[item.DocumentType ?? ""] ?? {
    label: "Dokument",
    kind: "other",
  };
  const amount = typeof item.Amount === "number" ? Math.round(item.Amount * 100) : undefined;
  // Nur ein Beleg braucht einen Betrag; eine Mahnung ohne soll nicht den ganzen Abruf abbrechen
  if (amount === undefined && !type.kind) throw new Error(`Dokument vom ${date} ohne Betrag`);
  const number = item.DocumentNumber?.trim();
  // Eine Mahnung kann die Nummer ihrer Rechnung tragen, und mehrere Mahnungen dieselbe
  const idSuffix = type.kind ? `-${type.kind}-${date}` : "";
  return {
    id: number ? `${number}${idSuffix}` : item.UekaId,
    date,
    ...(amount === undefined
      ? {}
      : { total: type.credit ? -Math.abs(amount) : amount, currency: "EUR" }),
    title: `VWFS ${type.label}${number ? ` ${number}` : ""}`,
    ...(type.kind ? { documentKind: type.kind } : {}),
    data: { uekaId: item.UekaId },
  };
}

/** pdf oder xml nach Inhalt und Typ; sonst null (etwa eine HTML-Fehlerseite) */
function fileExtension(bytes: Uint8Array, contentType: string): "pdf" | "xml" | null {
  const head = new TextDecoder().decode(bytes.slice(0, 64)).trimStart();
  if (head.startsWith("%PDF") || contentType.includes("pdf")) return "pdf";
  if (head.startsWith("<?xml") || contentType.includes("xml")) return "xml";
  return null;
}

export default defineBrowserRecipe({
  id: "vwfs-fleetonline-de",
  name: "VWFS FleetOnline",
  version: "1.0.0",
  loginUrl: `${BASE}/FleetOnline`,
  hosts: ["fleetonline.vwfs.com"],
  documentKinds: [
    { id: "payment-reminder", label: { de: "Zahlungserinnerung", en: "Payment reminder" } },
    { id: "other", label: { de: "Sonstiges Dokument", en: "Other document" } },
  ],

  async isLoggedIn({ page }) {
    await page.goto(COCKPIT);
    // Ohne Sitzung leitet das Portal auf /FleetOnline.Login/ um
    if (!new URL(page.url()).pathname.startsWith("/FleetOnline/")) return false;
    const r = await callApi(page, `${API}/PostBox/GetUnreadInvoiceCount`);
    if (r.status === 401 || r.status === 403) return false;
    if (r.status !== 200) throw new Error(`Anmeldung prüfen: HTTP ${r.status}`);
    return typeof r.json === "number";
  },

  async listInvoices({ page, step, log }, { since }) {
    await step("Portal öffnen", () => page.goto(COCKPIT));
    const items = await readPages({ page, step }, since);
    const invoices = await step("Dokumente auswerten", () =>
      items.map((item) => toInvoice(item, since)).filter((invoice) => invoice !== null),
    );
    log(`${items.length} Dokumente in der Postbox, ${invoices.length} ab ${since}`);
    return invoices;
  },

  async download({ step, fetchFile }, invoice) {
    const { uekaId } = invoice.data as { uekaId: string };
    const url = `${API}/DocumentDownload?documentId=${encodeURIComponent(uekaId)}`;
    const file = await step("Dokument laden", () => fetchFile(url));
    if (file.status === 401 || file.status === 403)
      throw new LoginRequiredError("Sitzung abgelaufen");
    const ext = fileExtension(file.bytes, file.contentType);
    if (file.status !== 200 || !ext)
      throw new Error(`Dokument: HTTP ${file.status} (${file.contentType || "ohne Typ"})`);
    return { bytes: file.bytes, filename: `vwfs-${invoice.id}.${ext}` };
  },
});
