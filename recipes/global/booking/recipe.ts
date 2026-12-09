/**
 * Booking.com für Unterkünfte: die Kommissionsrechnungen aus dem Extranet (Finanzen › Rechnungen). Die Seite
 * `finance_invoices.html` bringt alle Jahre schon als JSON im HTML mit (`partnerInvoices`), der Jahresfilter blendet
 * nur aus; deshalb ohne Filter und Seitentexte. Die Dezember-Rechnung ist im Januar datiert, hier zählt nur das Datum.
 *
 * Booking fragt je nach Bereich erneut nach dem zweiten Faktor: Angemeldet ist erst, wer die Rechnungsseite erreicht.
 * Die Sitzungskennung (`ses=`) steht in jeder Adresse und darf weder ins Protokoll noch in Meldungen, Titel oder
 * `data` (`scrubbed`). Nur lesen: Das Rezept öffnet Seiten und lädt PDFs, es klickt nichts an.
 */
import type { Page } from "playwright";
import type { BrowserContextForRecipe, InvoiceRef } from "../../../src/recipe/contract.ts";
import { defineBrowserRecipe, errorMessage } from "../../../src/recipe/contract.ts";

const ORIGIN = "https://admin.booking.com";
const INVOICES_PATH = "/hotel/hoteladmin/extranet_ng/manage/finance_invoices.html";
const DOCUMENT_PATH = "/fresa/extranet/finance/invoices/get_document";
const GROUP_PATH = "/hotel/hoteladmin/groups/";
const PROPERTY_LINKS = "a[href*='hotel_id=']";
const STORE = "script[data-capla-store-data]";
/** Felder für Passwort oder Code: Anmelde- oder Bestätigungsseite */
const CHALLENGE_FIELDS =
  "input[type='password'], input[autocomplete='one-time-code'], input[name*='code' i], input[inputmode='numeric']";
/** Hinweis „kein Zugriff“; die Rechnungsseite ruft das Rezept auf Englisch ab */
const NO_ACCESS =
  /\b(no access|access denied|not authori[sz]ed|(don't|don’t|do not) have (access|permission))\b/i;

const SIGN_IN_AGAIN =
  "Booking.com asks you to sign in or confirm again (second factor): click “Sign in again” on the account";
/** Wartezeiten im Abruf auf die Rechnungsseite und ihre Daten; Tests kürzen sie */
export const WAITS = { financeMs: 10_000, dataMs: 5_000 };
const noFinance = (denied: number, total: number) =>
  `No access to Finance for ${denied} of ${total} properties: ask the owner for the “Finance” permission, or use a login that has it`;

/** Eine Rechnung aus `partnerInvoices`, nur die Felder, die das Rezept braucht */
interface BookingInvoice {
  /** z. B. „1000-0000000000“, so heißt sie auch beim Herunterladen */
  invoiceName: string;
  /** Rechnungsdatum und Ende des abgerechneten Zeitraums, JJJJ-MM-TT */
  invoiceDate: string;
  dateUntil?: string;
  /** Unterkunft, an die die Rechnung geht */
  hotelId: number;
  /** In Währungseinheiten, nicht in Cent */
  invoiceAmount?: number;
  currencyCode?: string;
  invoiceType?: string;
}

/** Zum Herunterladen: die Unterkunft der Seite und `invoiceName` */
interface BookingData {
  property: string;
  name: string;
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
 * Sitzungskennung aus der Adresse des Tabs. Zeigt er eine Seite ohne sie (etwa „kein Zugriff“), gilt die zuletzt
 * gesehene; ist die inzwischen abgelaufen, leitet Booking beim nächsten Aufruf auf die Anmeldung um.
 */
const sessions = new WeakMap<Page, string>();

function sessionKey(page: Page): string {
  const url = new URL(page.url());
  const ses = isExtranet(url.href) ? url.searchParams.get("ses") : null;
  if (ses) sessions.set(page, ses);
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

function isGroupPage(url: string): boolean {
  return isExtranet(url) && new URL(url).pathname.startsWith(GROUP_PATH);
}

/** Wechselt von der Startseite einer Unterkunft zur Gruppen-Startseite, wenn sie eine verlinkt */
async function openGroupPage(page: Page): Promise<boolean> {
  const hrefs = await page
    .locator(`a[href*='${GROUP_PATH}']`)
    .evaluateAll((links) => links.map((a) => (a as HTMLAnchorElement).href));
  const href = hrefs.find(isGroupPage);
  if (!href) return false;
  await page.goto(href);
  if (!(await waitForExtranet(page))) throw new Error(SIGN_IN_AGAIN);
  return isGroupPage(page.url());
}

/**
 * Die Unterkünfte des Zugangs, von der Seite nach der Anmeldung aus. Mit einer Unterkunft nennt deren Adresse sie
 * (die Links dieser Seite nicht: Dort stehen auch fremde Nummern). Mit mehreren ist es die Gruppen-Startseite, oder
 * die Startseite verlinkt sie; nur dort zählen alle verlinkten Unterkünfte.
 */
async function findProperties(page: Page): Promise<string[]> {
  const own = new URL(page.url()).searchParams.get("hotel_id");
  if (!isGroupPage(page.url()) && !(await openGroupPage(page))) {
    if (own) return [own];
    throw new Error("No property found on the extranet start page");
  }
  // Die Liste der Gruppen-Startseite baut sich nach und nach auf
  await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
  const ids = await propertyIds(page);
  if (ids.length === 0) throw new Error("No property found on the group homepage");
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

/**
 * Liest `partnerInvoices` der Unterkunft aus dem JSON der Seite; läuft im Browser. Gibt es mehrere Abfragen für
 * dieselbe Unterkunft (etwa je Jahr), zählen alle; eine Rechnung in mehreren gilt einmal. Nur die Felder, die das
 * Rezept braucht, verlassen die Seite.
 */
function readStore({ selector, property }: { selector: string; property: string }): StoreResult {
  const found = new Map<string, BookingInvoice>();
  let matched = false;
  let redirected = false;
  for (const script of document.querySelectorAll(selector)) {
    let apollo: NonNullable<Store["apollo"]>;
    try {
      apollo = (JSON.parse(script.textContent ?? "") as Store).apollo ?? {};
    } catch {
      continue;
    }
    for (const [key, value] of Object.entries(apollo.ROOT_QUERY ?? {})) {
      const args = /^partnerInvoices\((.*)\)$/.exec(key)?.[1];
      let debtor: unknown;
      try {
        debtor = JSON.parse(args ?? "null")?.input?.debtorId;
      } catch {
        continue;
      }
      if (String(debtor) !== property || !Array.isArray(value?.invoices)) continue;
      matched = true;
      redirected ||= Boolean(value.extraInfo?.redirectUrl);
      for (const ref of value.invoices) {
        const i = (apollo[ref.__ref] ?? {}) as BookingInvoice;
        found.set(i.invoiceName ?? `#${found.size}`, {
          invoiceName: i.invoiceName,
          invoiceDate: i.invoiceDate,
          dateUntil: i.dateUntil,
          hotelId: i.hotelId,
          invoiceAmount: i.invoiceAmount,
          currencyCode: i.currencyCode,
          invoiceType: i.invoiceType,
        });
      }
    }
  }
  return matched ? { invoices: [...found.values()], redirected } : null;
}

type PageState =
  | { kind: "data"; invoices: BookingInvoice[]; redirected: boolean }
  | { kind: "denied" | "challenge" | "signed-out" | "blocked" | "unknown" };

/** Was die Rechnungsseite gerade zeigt */
async function readInvoicesPage(
  page: Page,
  property: string,
  status: number | undefined,
): Promise<PageState> {
  if (!isExtranet(page.url())) return { kind: "signed-out" };
  // Lädt die Seite gerade neu (Umleitung per Skript), gibt es noch nichts zu lesen
  const found = await page.evaluate(readStore, { selector: STORE, property }).catch(() => null);
  if (found && found.invoices.length > 0) return { kind: "data", ...found };
  if (!found && (await page.locator(CHALLENGE_FIELDS).count()) > 0) return { kind: "challenge" };
  // innerText, nicht textContent: Sonst zählten auch die Texte im JSON der Seite
  const text = await page
    .locator("body")
    // biome-ignore lint/performance/useDomNodeTextContent: nur der sichtbare Text zählt
    .innerText({ timeout: 2_000 })
    .catch(() => "");
  // Sperrseite eines Netzwerkdienstes, kein Rechteproblem
  if (!found && /Reference\s+#|errors\.edgesuite\.net|Ray ID/i.test(text)) {
    return { kind: "blocked" };
  }
  if (status === 403 || NO_ACCESS.test(text)) return { kind: "denied" };
  return found ? { kind: "data", ...found } : { kind: "unknown" };
}

function gotoInvoices(page: Page, property: string) {
  const params = { hotel_id: property, lang: "en", ses: sessionKey(page) };
  return page.goto(extranetUrl(INVOICES_PATH, params), { waitUntil: "domcontentloaded" });
}

/**
 * Ist die Rechnungsseite erreichbar, also ohne weitere Anmeldung oder Bestätigung? Wartet bis `patienceMs`, solange
 * etwas anderes zu sehen ist (im Login-Fenster bestätigt der Nutzer dort gerade), und kehrt danach zur Seite zurück.
 * Eine geänderte Seite mit dem Menü des Extranets gilt als erreichbar: Den Fehler meldet dann die Liste.
 */
export async function reachesInvoices(
  page: Page,
  property: string,
  patienceMs: number,
): Promise<boolean> {
  const onInvoices = () => new URL(page.url()).pathname === INVOICES_PATH;
  let status = onInvoices() ? undefined : (await gotoInvoices(page, property))?.status();
  let returned = false;
  for (let waited = 0; ; waited += 500) {
    if (new URL(page.url()).hostname === "account.booking.com") return false;
    const { kind } = await readInvoicesPage(page, property, status);
    if (kind === "data" || kind === "denied" || kind === "blocked") return true;
    const menu = kind === "unknown" && (await page.locator(PROPERTY_LINKS).count()) > 0;
    if (menu && !onInvoices() && !returned) {
      returned = true;
      status = (await gotoInvoices(page, property))?.status();
      continue;
    }
    if (menu && waited >= Math.min(3_000, patienceMs)) return true;
    if (waited >= patienceMs) return false;
    await page.waitForTimeout(500);
  }
}

/**
 * Öffnet die Rechnungen einer Unterkunft. `null`: Dieser Zugang darf deren Finanzen nicht sehen. Alles andere ohne
 * Rechnungsdaten ist ein Fehler (Anmeldung, zweite Bestätigung, geänderte Seite), nie eine leere Liste.
 */
async function openInvoices(page: Page, property: string): Promise<BookingInvoice[] | null> {
  const status = (await gotoInvoices(page, property))?.status();
  let state = await readInvoicesPage(page, property, status);
  for (let waited = 0; state.kind === "unknown" && waited < WAITS.dataMs; waited += 500) {
    await page.waitForTimeout(500);
    state = await readInvoicesPage(page, property, status);
  }
  switch (state.kind) {
    case "signed-out":
    case "challenge":
      throw new Error(SIGN_IN_AGAIN);
    case "blocked":
      throw new Error("Booking.com blocked the page; try again later");
    case "denied":
      return null;
    case "unknown":
      throw new Error(
        "No invoice data on the Finance page (missing permission, a confirmation request or a changed page)",
      );
    default:
      if (state.invoices.length === 0 && state.redirected) {
        throw new Error("Booking.com keeps the invoices of this property on another page");
      }
      return state.invoices;
  }
}

/** Eintrag aus `partnerInvoices` → Rechnung für Abgeholt; fehlt etwas, ist das ein Fehler */
function toInvoiceRef(invoice: BookingInvoice, property: string, several: boolean): InvoiceRef {
  const { invoiceName: name, invoiceDate: date, hotelId, invoiceAmount: amount } = invoice;
  const valid =
    /^[A-Za-z0-9_-]+$/.test(name ?? "") &&
    /^\d{4}-\d{2}-\d{2}$/.test(date ?? "") &&
    hotelId &&
    typeof amount === "number" &&
    invoice.currencyCode;
  if (!valid)
    throw new Error(
      "An invoice lacks number, date, property, amount or currency: Booking.com changed its data",
    );
  // Nur diese Art ist belegt; Gutschriften und anderes meldet das Rezept, bis es jemand einbaut
  if (invoice.invoiceType !== "reservations_statement") {
    // Die Art kommt von der Seite: nur harmlose Zeichen in die Meldung
    const kind = String(invoice.invoiceType);
    throw new Error(`Unknown invoice type: ${/^[\w.-]{1,40}$/.test(kind) ? kind : "unreadable"}`);
  }
  return {
    // Über Unterkünfte eindeutig; die Unterkunft der Rechnung, nicht der Seite, damit nichts doppelt kommt
    id: `${hotelId}-${name}`,
    date,
    total: Math.round(amount * 100),
    currency: invoice.currencyCode,
    title: `Booking.com invoice ${(invoice.dateUntil || date).slice(0, 7)}${several ? ` (property ${hotelId})` : ""}`,
    data: { property, name } satisfies BookingData,
  };
}

/**
 * Alle Rechnungen ab `since` über alle Unterkünfte. Fehlt bei einer das Finanzrecht, scheitert die Liste: Der Vertrag
 * kennt keinen Teilerfolg, und ein Erfolg ohne diese Unterkunft sähe vollständig aus.
 */
async function listAll(
  ctx: Pick<BrowserContextForRecipe, "page" | "log">,
  since: string,
): Promise<InvoiceRef[]> {
  await ctx.page.goto(`${ORIGIN}/`); // von der Startseite aus: Nur sie nennt die Unterkünfte
  if (!(await waitForExtranet(ctx.page))) throw new Error(SIGN_IN_AGAIN);
  sessionKey(ctx.page); // vor dem nächsten Seitenwechsel merken
  const properties = await findProperties(ctx.page);
  const several = properties.length > 1;
  const invoices = new Map<string, InvoiceRef>();
  let denied = 0;
  for (const property of properties) {
    const entries = await openInvoices(ctx.page, property);
    if (!entries) denied++;
    for (const entry of entries ?? []) {
      const invoice = toInvoiceRef(entry, property, several);
      if (invoice.date >= since) invoices.set(invoice.id, invoice);
    }
  }
  if (denied > 0) throw new Error(noFinance(denied, properties.length));
  ctx.log(`${invoices.size} invoices from ${properties.length} properties`);
  return [...invoices.values()];
}

/** Tabs, deren Anmeldung beim Herunterladen abgelaufen ist: Weitere Versuche wären sinnlos */
const expired = new WeakSet<Page>();

async function downloadPdf(
  ctx: Pick<BrowserContextForRecipe, "page" | "fetchFile">,
  { property, name }: BookingData,
) {
  if (expired.has(ctx.page)) throw new Error(SIGN_IN_AGAIN);
  // `lang` ändert die Sprache der PDF nicht
  const params = { ses: sessionKey(ctx.page), hotel_id: property, lang: "en", invoice_name: name };
  const url = extranetUrl(DOCUMENT_PATH, params);
  const file = await ctx.fetchFile(url);
  const isPdf = new TextDecoder().decode(file.bytes.subarray(0, 5)) === "%PDF-";
  if (file.status === 200 && isPdf) {
    return { bytes: file.bytes, filename: `booking-${name}.pdf` };
  }
  // Warum? Die Rechnungsseite sagt, ob die Anmeldung oder das Recht fehlt
  const entries = await openInvoices(ctx.page, property).catch((error) => {
    if (errorMessage(error) === SIGN_IN_AGAIN) expired.add(ctx.page);
    throw error;
  });
  if (!entries) throw new Error(noFinance(1, 1));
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
      // Beim Abruf ist der Tab leer; im Login-Fenster steht er schon irgendwo: dann nicht wegnavigieren
      const fresh = page.url() === "about:blank";
      if (fresh) await page.goto(`${ORIGIN}/`);
      const until = Date.now() + 5 * 60_000; // gemeinsame Frist für beide Wartezeiten im Fenster
      if (!(await waitForExtranet(page, { codeWaitMs: fresh ? 30_000 : 5 * 60_000 }))) return false;
      const url = new URL(page.url());
      const property = isGroupPage(url.href)
        ? (await propertyIds(page))[0]
        : url.searchParams.get("hotel_id");
      if (!property) return true; // Den Fehler meldet die Liste
      return reachesInvoices(page, property, fresh ? WAITS.financeMs : until - Date.now());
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
