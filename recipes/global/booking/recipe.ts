/**
 * Booking.com für Unterkünfte: die Rechnungen, die Booking an die Unterkunft stellt (Kommission), aus dem Extranet
 * unter Finanzen › Rechnungen. Die Seite `finance_invoices.html` bringt alle Rechnungen aller Jahre schon im HTML mit
 * (JSON in `script[data-capla-store-data]`, Abfrage `partnerInvoices`); der Jahresfilter der Seite blendet nur aus.
 * Das Rezept liest dieses JSON und braucht deshalb weder Jahresfilter noch Seitentexte. Die Dezember-Rechnung trägt
 * ein Datum im Januar und steht im Filter beim Vorjahr; hier zählt allein ihr Rechnungsdatum.
 *
 * Mehrere Unterkünfte: Dann landet man auf der Gruppen-Startseite; das Rezept holt jede dort verlinkte Unterkunft.
 *
 * Die Sitzungskennung (`ses=`) steht in jeder Adresse des Extranets. Sie darf weder ins Protokoll noch in
 * Fehlermeldungen, Titel oder `data`: Jeder Schritt läuft deshalb durch `scrubbed`.
 *
 * Nur lesen: Das Rezept öffnet Seiten und lädt PDFs, es klickt nichts an.
 */
import type { Page } from "playwright";
import type { BrowserContextForRecipe, InvoiceRef } from "../../../src/recipe/contract.ts";
import { defineBrowserRecipe, errorMessage } from "../../../src/recipe/contract.ts";

const ORIGIN = "https://admin.booking.com";
const INVOICES_PATH = "/hotel/hoteladmin/extranet_ng/manage/finance_invoices.html";
const DOCUMENT_PATH = "/fresa/extranet/finance/invoices/get_document";
const PROPERTY_LINKS = "a[href*='hotel_id=']";
const GROUP_LINKS = "a[href*='/hoteladmin/groups/']";
const STORE = "script[data-capla-store-data]";
/** Felder für Passwort oder Code: Anmelde- oder Bestätigungsseite */
const CHALLENGE_FIELDS =
  "input[type='password'], input[autocomplete='one-time-code'], input[name*='code' i], input[inputmode='numeric']";
/** Hinweis „kein Zugriff“, englisch und deutsch (Booking zeigt die Sprache des Kontos) */
const NO_ACCESS =
  /\b(no access|access denied|not authori[sz]ed|(don't|don’t|do not) have (access|permission)|keinen zugriff|keine berechtigung|nicht berechtigt|zugriff verweigert)\b/i;

const SIGN_IN_AGAIN =
  "Booking.com asks you to sign in or confirm again (second factor): click “Sign in” on the account";
const NO_FINANCE =
  "No access to Finance: ask the property owner for the “Finance” permission, or use a login that has it";

/** Eine Rechnung aus `partnerInvoices`, nur die Felder, die das Rezept braucht */
interface BookingInvoice {
  /** z. B. „1000-0000000000“, so heißt sie auch beim Herunterladen */
  invoiceName: string;
  /** JJJJ-MM-TT */
  invoiceDate: string;
  /** Ende des abgerechneten Zeitraums, JJJJ-MM-TT */
  dateUntil?: string;
  /** Unterkunft, an die die Rechnung geht */
  hotelId: number;
  /** In Währungseinheiten, nicht in Cent */
  invoiceAmount?: number;
  currencyCode?: string;
}

interface BookingData {
  /** Unterkunft, mit deren Seite die PDF geladen wird */
  property: string;
  /** `invoiceName`; fehlt bei einer Unterkunft ohne Finanzrecht */
  name?: string;
}

/** Entfernt Adressen und die Sitzungskennung aus einer Meldung */
function redact(text: string): string {
  return text.replace(/https?:\/\/[^\s"']+/gi, "…").replace(/\bses=[^&\s"']+/gi, "ses=…");
}

/** Führt `fn` aus; die Meldung eines Fehlers ist danach ohne Adresse (Playwright nennt sie in seinen Fehlern) */
async function scrubbed<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    throw new Error(redact(errorMessage(error)));
  }
}

function isExtranet(url: string): boolean {
  const { origin, pathname } = new URL(url);
  return origin === ORIGIN && !/sign-?in|log-?in/i.test(pathname);
}

/**
 * Sitzungskennung und Sprache aus der Adresse des Tabs. Zeigt er eine Seite ohne sie (etwa „kein Zugriff“), gilt
 * die zuletzt gesehene; ist die inzwischen abgelaufen, leitet Booking beim nächsten Aufruf auf die Anmeldung um.
 */
const sessions = new WeakMap<Page, { ses: string; lang: string }>();

function session(page: Page): { ses: string; lang: string } {
  const url = new URL(page.url());
  const ses = isExtranet(url.href) ? url.searchParams.get("ses") : null;
  if (ses) sessions.set(page, { ses, lang: url.searchParams.get("lang") ?? "en" });
  const known = sessions.get(page);
  if (!known) throw new Error(SIGN_IN_AGAIN);
  return known;
}

function extranetUrl(path: string, params: Record<string, string>): string {
  return `${ORIGIN}${path}?${new URLSearchParams(params)}`;
}

/**
 * Wartet, bis das Extranet seine Unterkünfte zeigt (angemeldet) oder Booking auf die Anmeldung umleitet. Die Adresse
 * allein reicht nicht: Während der zweiten Bestätigung sieht sie schon wie das Extranet aus. Solange nach einem Code
 * gefragt wird und `codeWaitMs` nicht um ist, wartet es weiter (Login-Fenster: der Nutzer tippt gerade).
 */
export async function waitForExtranet(
  page: Page,
  { waitMs = 30_000, codeWaitMs = waitMs }: { waitMs?: number; codeWaitMs?: number } = {},
): Promise<boolean> {
  for (let waited = 0; ; waited += 500) {
    const url = page.url();
    if (new URL(url).hostname === "account.booking.com") return false;
    if (isExtranet(url) && new URL(url).searchParams.has("ses")) {
      if ((await page.locator(PROPERTY_LINKS).count()) > 0) return true;
    }
    const asksCode = (await page.locator(CHALLENGE_FIELDS).count()) > 0;
    if (waited >= (asksCode ? codeWaitMs : waitMs)) return false;
    await page.waitForTimeout(500);
  }
}

async function propertyIds(page: Page): Promise<string[]> {
  const hrefs = await page
    .locator(PROPERTY_LINKS)
    .evaluateAll((links) => links.map((a) => (a as HTMLAnchorElement).href));
  const ids = hrefs
    .map((href) => new URL(href))
    .filter((url) => url.origin === ORIGIN)
    .map((url) => url.searchParams.get("hotel_id") ?? "")
    .filter((id) => /^\d+$/.test(id));
  return [...new Set(ids)];
}

/**
 * Die Unterkünfte des Zugangs, von der Seite nach der Anmeldung aus. Mit einer Unterkunft nennt deren Adresse sie
 * (die Links dieser Seite nicht: Dort stehen auch fremde Nummern). Mit mehreren ist es die Gruppen-Startseite ohne
 * `hotel_id`, oder die Seite verlinkt sie; dann zählen alle Unterkünfte, die sie verlinkt.
 */
async function findProperties(page: Page): Promise<string[]> {
  const own = new URL(page.url()).searchParams.get("hotel_id");
  const group = page.locator(GROUP_LINKS);
  if (own && (await group.count()) > 0) {
    const href = await group.first().evaluate((a) => (a as HTMLAnchorElement).href);
    if (isExtranet(href)) {
      await page.goto(href);
      if (!(await waitForExtranet(page))) throw new Error(SIGN_IN_AGAIN);
    }
  } else if (own) {
    return [own];
  }
  // Die Liste der Gruppen-Startseite baut sich nach und nach auf
  await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
  const ids = await propertyIds(page);
  if (ids.length === 0) throw new Error("No property found on the extranet start page");
  return ids;
}

type StoreResult = { invoices: BookingInvoice[]; redirected: boolean } | null;

/** So sieht das JSON der Seite aus (Apollo-Cache), soweit das Rezept es liest */
interface Store {
  apollo?: Record<string, unknown> & {
    ROOT_QUERY?: Record<
      string,
      { invoices?: { __ref: string }[]; extraInfo?: { redirectUrl?: string | null } } | null
    >;
  };
}

/** Liest `partnerInvoices` der Unterkunft aus dem JSON der Seite; läuft im Browser */
function readStore({ selector, property }: { selector: string; property: string }): StoreResult {
  for (const script of document.querySelectorAll(selector)) {
    let apollo: NonNullable<Store["apollo"]>;
    try {
      apollo = (JSON.parse(script.textContent ?? "") as Store).apollo ?? {};
    } catch {
      continue;
    }
    for (const [key, value] of Object.entries(apollo.ROOT_QUERY ?? {})) {
      const args = /^partnerInvoices\((.*)\)$/.exec(key)?.[1];
      if (!args || String(JSON.parse(args)?.input?.debtorId) !== property) continue;
      if (!Array.isArray(value?.invoices)) continue;
      // Nur die Felder des Rezepts: Das JSON enthält auch Anschrift und Bankdaten
      const invoices = value.invoices.map((ref) => {
        const { invoiceName, invoiceDate, dateUntil, hotelId, invoiceAmount, currencyCode } =
          (apollo[ref.__ref] ?? {}) as BookingInvoice;
        return { invoiceName, invoiceDate, dateUntil, hotelId, invoiceAmount, currencyCode };
      });
      return { invoices, redirected: Boolean(value.extraInfo?.redirectUrl) };
    }
  }
  return null;
}

/**
 * Öffnet die Rechnungen einer Unterkunft. `null`: Dieser Zugang darf deren Finanzen nicht sehen. Alles andere ohne
 * Rechnungsdaten ist ein Fehler (Anmeldung, zweite Bestätigung, geänderte Seite), nie eine leere Liste.
 */
async function openInvoices(
  page: Page,
  property: string,
  { waitMs = 5_000 }: { waitMs?: number } = {},
): Promise<BookingInvoice[] | null> {
  const { ses, lang } = session(page);
  const response = await page.goto(extranetUrl(INVOICES_PATH, { hotel_id: property, lang, ses }), {
    waitUntil: "domcontentloaded",
  });
  if (!isExtranet(page.url())) throw new Error(SIGN_IN_AGAIN);
  // Lädt die Seite gerade neu (Umleitung per Skript), gibt es noch nichts zu lesen
  const data = () => page.evaluate(readStore, { selector: STORE, property }).catch(() => null);
  let found = await data();
  for (let waited = 0; !found && waited < waitMs; waited += 500) {
    if (response?.status() === 403) break;
    await page.waitForTimeout(500);
    if (!isExtranet(page.url())) throw new Error(SIGN_IN_AGAIN);
    found = await data();
  }
  if (found && found.invoices.length > 0) return found.invoices;
  if ((await page.locator(CHALLENGE_FIELDS).count()) > 0 && !found) throw new Error(SIGN_IN_AGAIN);
  // innerText, nicht textContent: Sonst zählten auch die Texte im JSON der Seite
  // biome-ignore lint/performance/useDomNodeTextContent: nur der sichtbare Text zählt
  const text = await page.locator("body").innerText();
  // Sperrseite eines Netzwerkdienstes, kein Rechteproblem
  if (/Reference\s+#|errors\.edgesuite\.net|Ray ID/i.test(text)) {
    throw new Error("Booking.com blocked the page; try again later");
  }
  if (response?.status() === 403 || NO_ACCESS.test(text)) return null;
  if (found?.redirected) {
    throw new Error("Booking.com keeps the invoices of this property on another page");
  }
  if (found) return found.invoices;
  throw new Error(
    "No invoice data on the Finance page (missing permission, a confirmation request or a changed page)",
  );
}

/** Eintrag aus `partnerInvoices` → Rechnung für Abgeholt; fehlt etwas, ist das ein Fehler, kein Auslassen */
function toInvoiceRef(invoice: BookingInvoice, property: string, several: boolean): InvoiceRef {
  const { invoiceName: name, invoiceDate: date, hotelId, invoiceAmount, currencyCode } = invoice;
  if (!/^[A-Za-z0-9_-]+$/.test(name ?? "") || !date || !hotelId) {
    throw new Error("An invoice has no number, date or property: Booking.com changed its data");
  }
  const month = (invoice.dateUntil || date).slice(0, 7);
  return {
    // Über Unterkünfte eindeutig; die Unterkunft der Rechnung, nicht der Seite, damit nichts doppelt kommt
    id: `${hotelId}-${name}`,
    date,
    total: typeof invoiceAmount === "number" ? Math.round(invoiceAmount * 100) : undefined,
    currency: currencyCode || undefined,
    title: `Booking.com invoice ${month}${several ? ` (property ${hotelId})` : ""}`,
    data: { property, name } satisfies BookingData,
  };
}

/**
 * Alle Rechnungen ab `since` über alle Unterkünfte. Fehlt nur bei einzelnen das Finanzrecht, steht für jede ein
 * Platzhalter in der Liste, dessen „Download“ scheitert: So kommen die übrigen an, und der Abruf meldet trotzdem
 * einen Fehler (der Vertrag kennt keinen Teilerfolg). Fehlt es überall, scheitert gleich die Liste.
 */
async function listAll(
  ctx: Pick<BrowserContextForRecipe, "page" | "log">,
  since: string,
): Promise<InvoiceRef[]> {
  session(ctx.page); // vor dem ersten Seitenwechsel merken
  const properties = await findProperties(ctx.page);
  const several = properties.length > 1;
  const invoices = new Map<string, InvoiceRef>();
  const denied: string[] = [];
  for (const property of properties) {
    const entries = await openInvoices(ctx.page, property);
    if (!entries) {
      denied.push(property);
      continue;
    }
    for (const entry of entries) {
      const invoice = toInvoiceRef(entry, property, several);
      if (invoice.date >= since) invoices.set(invoice.id, invoice);
    }
  }
  if (denied.length === properties.length) throw new Error(NO_FINANCE);
  ctx.log(`${invoices.size} invoices from ${properties.length - denied.length} properties`);
  const today = new Date().toISOString().slice(0, 10);
  const placeholders = denied.map((property) => ({
    id: `no-finance-access-${property}`,
    date: today > since ? today : since,
    title: `No access to Finance (property ${property})`,
    data: { property } satisfies BookingData,
  }));
  return [...invoices.values(), ...placeholders];
}

async function downloadPdf(
  ctx: Pick<BrowserContextForRecipe, "page" | "fetchFile">,
  { property, name }: BookingData,
) {
  if (!name) throw new Error(NO_FINANCE);
  const { ses, lang } = session(ctx.page);
  const url = extranetUrl(DOCUMENT_PATH, { ses, hotel_id: property, lang, invoice_name: name });
  const file = await ctx.fetchFile(url);
  const isPdf = new TextDecoder().decode(file.bytes.subarray(0, 5)) === "%PDF-";
  if (file.status === 200 && isPdf) {
    return { bytes: file.bytes, filename: `booking-${name}.pdf` };
  }
  // Warum? Die Rechnungsseite sagt, ob die Anmeldung oder das Recht fehlt
  if (!(await openInvoices(ctx.page, property))) throw new Error(NO_FINANCE);
  throw new Error(`Booking.com did not return a PDF (status ${file.status})`);
}

export default defineBrowserRecipe({
  id: "booking",
  name: "Booking.com",
  version: "1.0.0",
  loginUrl: `${ORIGIN}/`,
  hosts: ["admin.booking.com", "account.booking.com"],

  async isLoggedIn({ page }) {
    return scrubbed(async () => {
      // Beim Abruf ist der Tab leer. Im Login-Fenster steht er schon irgendwo: dann nur zusehen, nicht wegnavigieren
      const fresh = page.url() === "about:blank";
      if (fresh) await page.goto(`${ORIGIN}/`);
      return waitForExtranet(page, { codeWaitMs: fresh ? 30_000 : 5 * 60_000 });
    });
  },

  async listInvoices({ page, step, log }, { since }) {
    return step("Read invoices", () => scrubbed(() => listAll({ page, log }, since)));
  },

  async download({ page, step, fetchFile }, invoice) {
    return step("Download invoice PDF", () =>
      scrubbed(() => downloadPdf({ page, fetchFile }, invoice.data as BookingData)),
    );
  },
});
