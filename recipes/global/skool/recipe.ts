/**
 * Skool: Rechnungen für bezahlte Mitgliedschaften in Communities, aus Einstellungen › Zahlungsverlauf
 * (`/settings?t=payment-history`). Die Seite lädt die Liste über `api2.skool.com/self/invoices` (je 20, weitere
 * hinter dem Knopf unter der Liste); das Rezept liest diese Antworten mit. Direkt lässt sich der Endpunkt nicht
 * abrufen (AWS WAF). Jede Rechnung liegt unter `/<Community>/--/inv/<Stripe-Rechnungs-ID>` als Webseite ohne
 * PDF-Knopf; das Rezept druckt sie als PDF. Mehrere Communities sind möglich.
 *
 * Nur lesen: Außer dem Knopf „Mehr laden“, der die Liste nachlädt, klickt das Rezept nichts an.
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

/** Höchstzahl der Klicks auf „Mehr laden“ (je 20 Rechnungen) */
const MAX_LOAD_MORE = 50;

/**
 * Der Knopf „Mehr laden“: Er steht unter der Liste und ist der einzige sichtbare, beschriftete Knopf (Rolle
 * `button`, nicht `submit`) nach dem letzten Rechnungslink. Gesucht über Rolle und Lage, nicht über den Text, weil
 * Skool in der Sprache des Kontos erscheint, nicht in der des Browsers. Gibt es dort nicht genau einen solchen
 * Knopf, null: Dann klickt das Rezept nichts.
 */
async function loadMoreButton(page: Page) {
  const after = await page
    .locator(INVOICE_LINKS)
    .last()
    .locator("xpath=following::*[self::button or @role='button']")
    .all();
  const candidates = [];
  for (const element of after) {
    // Unsichtbare oder leere Knöpfe (Skool hat dort einen versteckten) zählen nicht
    if (!(await element.isVisible())) continue;
    if (!(await element.textContent())?.trim()) continue;
    if ((await element.getAttribute("type")) === "submit") continue;
    candidates.push(element);
  }
  return candidates.length === 1 ? candidates[0]! : null;
}

/**
 * Öffnet den Zahlungsverlauf und sammelt die Antworten von `/self/invoices`. Weitere Rechnungen lädt nur der Knopf
 * „Mehr laden“ (Paul, 2026-12-04: zählt als Lesen); sonst klickt das Rezept nichts an. Die Schleife hört auf, wenn
 * Skool keine weiteren meldet, die älteste vor `since` liegt (nach einem erfolgreichen Abruf gibt die App das
 * Datum des letzten Abrufs minus 31 Tage vor, meist reicht dann die erste Seite), der Knopf fehlt, keine neuen
 * Rechnungen dazukommen oder nach `MAX_LOAD_MORE` Klicks.
 */
async function loadInvoices(
  page: Page,
  since: string,
  log: (message: string) => void,
): Promise<SkoolInvoice[]> {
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
  const uniqueCount = () => new Set(invoices.map((i) => i.invoice_id)).size;
  for (let clicks = 0; hasMore; clicks++) {
    const oldest = invoices.at(-1);
    if (oldest && isoDay(oldest.invoice_created_at) < since) break;
    if (clicks >= MAX_LOAD_MORE) {
      log(`Stopped after ${MAX_LOAD_MORE} clicks on "Load more"; older invoices were not read`);
      break;
    }
    const button = await loadMoreButton(page);
    if (!button) {
      log(
        'Skool reports more invoices, but there is no "Load more" button; older invoices were not read',
      );
      break;
    }
    const before = { responses, unique: uniqueCount() };
    await button.click();
    if (!(await waitUntil(page, () => responses > before.responses, 30_000))) {
      throw new Error("Payment history: more invoices did not load");
    }
    if (uniqueCount() === before.unique) break;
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
    const raw = await step("Read payment history", () => loadInvoices(page, since, log));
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
