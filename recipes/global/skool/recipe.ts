/**
 * Skool: Rechnungen für bezahlte Mitgliedschaften in Communities, aus Einstellungen › Zahlungsverlauf
 * (`/settings?t=payment-history`). Die Seite lädt die Liste über `api2.skool.com/self/invoices` (je 20, weitere
 * hinter dem Knopf unter der Liste); das Rezept liest diese Antworten mit. Direkt lässt sich der Endpunkt nicht
 * abrufen (AWS WAF). Jede Rechnung liegt unter `/<Community>/--/inv/<Stripe-Rechnungs-ID>` als Webseite ohne
 * PDF-Knopf; das Rezept druckt sie als PDF. Mehrere Communities sind möglich.
 *
 * Nur lesen: Außer dem Knopf, der weitere Rechnungen nachlädt, klickt das Rezept nichts an.
 */
import type { Page } from "playwright";
import type { InvoiceRef } from "../../../src/recipe/contract.ts";
import { defineBrowserRecipe } from "../../../src/recipe/contract.ts";

const ORIGIN = "https://www.skool.com";
const HISTORY = `${ORIGIN}/settings?t=payment-history`;
const INVOICE_LINKS = "a[href*='/--/inv/']";

/** Eine Rechnung aus `/self/invoices`, nur die Felder, die das Rezept braucht */
export interface SkoolInvoice {
  invoice_id: string;
  invoice_number?: string;
  /** `name` ist der Pfad der Community, `metadata.display_name` ihr Anzeigename */
  group?: { name?: string; metadata?: { display_name?: string } };
  /** Sekunden seit 1970 */
  invoice_created_at: number;
  /** Gezahlter Betrag in Cent */
  amount: number;
  /** Kleingeschrieben, z. B. „usd“ */
  currency?: string;
  refunded?: boolean;
}

interface InvoicePage {
  invoices?: SkoolInvoice[];
  has_more?: boolean;
}

interface SkoolInvoiceData {
  path: string;
  number: string;
}

/** Sekunden seit 1970 als JJJJ-MM-TT in der Zeitzone des Browsers (für global: die des Rechners) */
export function isoDay(seconds: number, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(seconds * 1000));
}

/** Eintrag aus `/self/invoices` → Rechnung für Abgeholt; ohne Kennung oder Community null */
export function toInvoiceRef(invoice: SkoolInvoice, timeZone?: string): InvoiceRef | null {
  const group = invoice.group?.name;
  if (!/^in_[A-Za-z0-9]+$/.test(invoice.invoice_id) || !group) return null;
  const community = invoice.group?.metadata?.display_name || group;
  return {
    id: invoice.invoice_id,
    date: isoDay(invoice.invoice_created_at, timeZone),
    total: invoice.amount,
    currency: (invoice.currency || "usd").toUpperCase(),
    title: `Skool ${community}${invoice.refunded ? " (refunded)" : ""}`,
    data: {
      path: `/${encodeURIComponent(group)}/--/inv/${invoice.invoice_id}?cus=true`,
      number: invoice.invoice_number || invoice.invoice_id,
    } satisfies SkoolInvoiceData,
  };
}

/** Wartet, bis `ready()` gilt; nach `ms` false */
async function waitUntil(page: Page, ready: () => boolean, ms: number): Promise<boolean> {
  for (let waited = 0; waited < ms && !ready(); waited += 250) await page.waitForTimeout(250);
  return ready();
}

/**
 * Öffnet den Zahlungsverlauf und sammelt die Antworten von `/self/invoices`. Solange Skool weitere meldet und die
 * älteste noch nicht vor `since` liegt, lädt der Knopf unter der Liste (der einzige nach dem letzten
 * Rechnungslink, ohne Text gesucht, weil Skool in der Sprache des Kontos erscheint) die nächsten nach.
 */
async function loadInvoices(page: Page, since: string): Promise<SkoolInvoice[]> {
  const invoices: SkoolInvoice[] = [];
  let responses = 0;
  let hasMore = false;
  page.on("response", async (response) => {
    const url = new URL(response.url());
    if (url.host !== "api2.skool.com" || url.pathname !== "/self/invoices") return;
    // Eine Antwort, deren Inhalt nicht mehr lesbar ist (etwa vom Laden in isLoggedIn, wenn die Seite schon neu
    // lädt), zählt nicht; sonst sähe eine leere Liste wie „keine Rechnungen“ aus
    const body = (await response.json().catch(() => null)) as InvoicePage | null;
    if (!Array.isArray(body?.invoices)) return;
    invoices.push(...body.invoices);
    hasMore = Boolean(body.has_more);
    responses++;
  });
  await page.goto(HISTORY);
  if (!(await waitUntil(page, () => responses > 0, 30_000))) {
    throw new Error("Payment history did not load");
  }
  for (let round = 0; round < 100 && hasMore; round++) {
    const oldest = invoices.at(-1);
    if (oldest && isoDay(oldest.invoice_created_at) < since) break;
    const before = responses;
    await page.locator(INVOICE_LINKS).last().locator("xpath=following::button[1]").click();
    if (!(await waitUntil(page, () => responses > before, 30_000))) {
      throw new Error("Payment history: more invoices did not load");
    }
  }
  // Gegenprobe: Jede Rechnung, die die Seite verlinkt, muss auch gelesen sein
  const ids = new Set(invoices.map((i) => i.invoice_id));
  const linked = await page
    .locator(INVOICE_LINKS)
    .evaluateAll((links) =>
      links.map((a) => a.getAttribute("href")?.match(/\/inv\/(in_\w+)/)?.[1]),
    );
  const missing = linked.filter((id) => id && !ids.has(id)).length;
  if (missing > 0) throw new Error(`Payment history: ${missing} linked invoices were not read`);
  return invoices;
}

/**
 * Druckt hell, auch wenn das Konto auf dunkles Design steht (Skool hält das in den Kontoeinstellungen, nicht im
 * Browser; `prefers-color-scheme` ändert nichts). Gilt nur für diese Seite, an Skool ändert sich nichts.
 */
const LIGHT_PRINT = `@media print {
  html, body, body * { background-color: #fff !important; color: #000 !important; border-color: #ccc !important; }
}`;

export default defineBrowserRecipe({
  id: "skool",
  name: "Skool",
  version: "1.0.0",
  loginUrl: `${ORIGIN}/login`,
  hosts: ["www.skool.com", "api2.skool.com"],

  async isLoggedIn({ page }) {
    await page.goto(HISTORY);
    await page.waitForLoadState("load");
    // Ohne Sitzung leitet Skool auf /login?redirect=… um
    return new URL(page.url()).pathname === "/settings";
  },

  async listInvoices({ page, step, log }, { since }) {
    const raw = await step("Read payment history", () => loadInvoices(page, since));
    const invoices: InvoiceRef[] = [];
    const seen = new Set<string>();
    for (const entry of raw) {
      const invoice = toInvoiceRef(entry);
      if (!invoice || seen.has(invoice.id)) continue;
      seen.add(invoice.id);
      if (invoice.date >= since) invoices.push(invoice);
    }
    const communities = new Set(raw.map((i) => i.group?.name).filter(Boolean)).size;
    log(`${invoices.length} invoices from ${communities} communities`);
    return invoices;
  },

  async download({ page, step }, invoice) {
    const data = invoice.data as SkoolInvoiceData;
    await step("Open invoice", async () => {
      await page.goto(`${ORIGIN}${data.path}`);
      if (new URL(page.url()).pathname.startsWith("/login")) {
        throw new Error("Session expired: please log in again");
      }
      await page.getByText(data.number).first().waitFor({ timeout: 30_000 });
    });
    return step("Print invoice as PDF", async () => {
      await page.addStyleTag({ content: LIGHT_PRINT });
      await page.emulateMedia({ media: "print" });
      // page.pdf() geht nur headless; Abgeholt ruft headless ab
      const pdf = await page.pdf({ format: "A4", printBackground: true });
      await page.emulateMedia({ media: null });
      return { bytes: new Uint8Array(pdf), filename: `skool-${data.number}.pdf` };
    });
  },
});
