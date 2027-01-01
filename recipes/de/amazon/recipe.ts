/**
 * Amazon.de: Rechnungen der Bestellungen aus „Meine Bestellungen“, für Privat- und Business-Konten. Je
 * Bestellung führt der Link „Rechnung“ zu einem Popover mit den Dokumenten (Rechnung, Gutschrift …) als PDF
 * unter /documents/download/<id>/invoice.pdf. Bestellungen ohne Rechnung (Marktplatz-Händler, die noch
 * keine hochgeladen haben) bleiben liegen und kommen bei einem späteren Abruf dran.
 *
 * Ein Business-Konto zeigt dieselbe Seite, lädt die Bestellungen aber nachträglich per
 * POST /ab/your-orders/orderHistory; Popover und PDF sind dieselben (geprüft 2026-12). Die Amazon Business API
 * gibt es nur nach einer Freigabe durch Amazon; die bräuchte wohl jeder Nutzer selbst, darum der Weg über die Seite.
 */
import type { Page } from "playwright";
import type { BrowserContextForRecipe, InvoiceRef } from "../../../src/recipe/contract.ts";
import { defineBrowserRecipe, LoginRequiredError } from "../../../src/recipe/contract.ts";

const BASE = "https://www.amazon.de";
const ORDERS = `${BASE}/your-orders/orders`;
const BUSINESS_ORDERS = `${BASE}/ab/your-orders/orderHistory`;
/** Höchstens so viele Seiten Bestellungen je Jahr; mehr ist ein Fehler, kein stilles Ende */
const MAX_PAGES = 100;
/** So viele Bestellungen zeigt ein Business-Konto je Seite (geprüft 2026-12) */
const BUSINESS_PAGE_SIZE = 10;

const months = [
  "januar",
  "februar",
  "märz",
  "april",
  "mai",
  "juni",
  "juli",
  "august",
  "september",
  "oktober",
  "november",
  "dezember",
];

// Die Sprache der Seiten folgt der Spracheinstellung des Kontos auf amazon.de (Cookie lc-acbde),
// nicht dem Browser; das Präfix /-/de/ in der Adresse erzwingt kein Deutsch (geprüft 2026-12).
// Umstellen hieße, eine Einstellung des Kontos zu ändern, deshalb liest das Rezept beide Sprachen.
const monthsEn = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

/** „1. November 2026“ (Konto auf Deutsch) oder „1 November 2026“ (Konto auf Englisch) → 2026-11-01 */
export function isoDate(text: string): string {
  const [, day = "", name = "", year = ""] =
    text.match(/(\d{1,2})\.?\s*([A-Za-zäÄ]+)\s+(\d{4})/) ?? [];
  const lower = name.toLowerCase();
  const month = Math.max(months.indexOf(lower), monthsEn.indexOf(lower)) + 1;
  if (!year || month === 0) return text;
  return `${year}-${String(month).padStart(2, "0")}-${day.padStart(2, "0")}`;
}

/** „1.234,56 €“ oder „€1,234.56“ → 123456 */
export function cents(text: string): number | undefined {
  const [, euros, decimals] =
    text.match(/([\d.]+),(\d{2})(?!\d)/) ?? text.match(/([\d,]+)\.(\d{2})(?!\d)/) ?? [];
  if (!euros || !decimals) return undefined;
  const sign = text.includes("-") ? -1 : 1;
  return sign * (Number(euros.replace(/[.,]/g, "")) * 100 + Number(decimals));
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Rechnungs-Links aus dem Popover einer Bestellung; bei englischer Kontosprache mit Präfix /-/en/ */
export function documentLinks(html: string): { path: string; label: string }[] {
  return [
    ...html.matchAll(
      /href="((?:\/-\/[a-z]{2})?\/documents\/download\/[\w-]+\/[^"]+\.pdf)"[^>]*>\s*([^<]*?)\s*</g,
    ),
  ].map(([, path, label]) => ({
    path: path!.replace(/&amp;/g, "&"),
    label: label ?? "",
  }));
}

/**
 * Kennung je Dokument einer Bestellung aus den Beschriftungen im Popover. Die Dokument-ID im Link taugt dafür nicht:
 * Amazon vergibt sie bei jedem Abruf neu (geprüft 2026-12). Eine einzelne Rechnung heißt „Rechnung“, mehrere heißen
 * „Rechnung 1“, „Rechnung 2“. Gibt es mehrere einer Art, gehört ihre Anzahl zur Kennung: Kommt eine dazu, gelten alle
 * dieser Art als neu. So lädt der Abruf nach einer Umnummerierung etwas doppelt, statt eine Rechnung auszulassen.
 */
export function documentKeys(labels: string[]): string[] {
  const names = labels.map((label) => label || "Rechnung");
  const kindOf = (name: string) => name.replace(/\s*\d+$/, "");
  return names.map((name, index) => {
    const kind = kindOf(name);
    const sameKind = names.filter((other) => kindOf(other) === kind);
    if (sameKind.length === 1) return name;
    const distinct = new Set(sameKind).size === sameKind.length;
    const position = names.slice(0, index + 1).filter((other) => kindOf(other) === kind).length;
    return `${distinct ? name : `${kind} ${position}`} von ${sameKind.length}`;
  });
}

/**
 * Bestellnummer in der Kennung. Abos (D01-…) bekamen in einem Konto je Abrechnung eine neue Nummer (gemeldet 2026-12,
 * #214); das Abrechnungsdatum hält die Rechnungen auch bei gleicher Nummer auseinander.
 */
const orderKey = (orderId: string, date: string) =>
  /^\d/.test(orderId) ? orderId : `${orderId}/${date}`;

/** Eine Bestellung, wie sie auf der Seite steht: Text des Kopfes, je Zeile Beschriftung oder Wert */
interface RawCard {
  header: string;
  popover: string | null;
}

interface Card {
  orderId: string;
  date: string;
  total: number | undefined;
  popover: string | null;
}

interface OrderPage {
  cards: Card[];
  hasNext: boolean;
}

function parseCard({ header, popover }: RawCard): Card {
  const lines = header.split("\n").map((l) => l.trim());
  const after = (label: RegExp) => lines.find((_, i) => i > 0 && label.test(lines[i - 1]!)) ?? "";
  return {
    orderId: header.match(/\b(?:\d{3}|[A-Z]\d{2})-\d{7}-\d{7}\b/)?.[0] ?? "",
    // Sprache folgt dem Amazon-Konto: Deutsch oder Englisch
    // Abo-Karten (Prime …) nennen statt der Bestellung das Abrechnungsdatum
    date: isoDate(after(/BESTELLUNG AUFGEGEBEN|ORDER PLACED|ABGERECHNET AM|CHARGED ON/i)),
    // „Summe“ im Privatkonto, „Gesamt“ im Business-Konto
    total: cents(after(/^(SUMME|GESAMT|TOTAL)/i)),
    popover,
  };
}

/**
 * Liest die Köpfe der Bestellungen. Ein fehlendes Pflichtfeld ist ein Fehler statt still weniger Rechnungen
 * (docs/rezepte-entwickeln.md, „Rules“).
 */
function parseCards(raw: RawCard[], since: string): Card[] {
  const cards = raw.map(parseCard);
  if (cards.some((card) => !ISO_DATE.test(card.date))) {
    throw new Error("Bestellung ohne lesbares Datum: Kopf der Bestellkarte hat sich geändert");
  }
  if (cards.some((card) => card.popover && !card.orderId && card.date >= since)) {
    throw new Error("Bestellung ohne lesbare Nummer: Kopf der Bestellkarte hat sich geändert");
  }
  return cards;
}

/** Eine Seite Bestellungen eines Privatkontos: als `.order-card` schon im HTML der Seite */
async function readPersonalPage(
  page: Page,
  year: number,
  pageIndex: number,
  since: string,
): Promise<OrderPage> {
  await openOrders(page, `${ORDERS}?timeFilter=year-${year}&page=${pageIndex}`);
  const raw = await page.locator(".order-card").evaluateAll((cards) =>
    cards.map((card) => {
      const head = card.querySelector(".order-header") as HTMLElement | null;
      const invoiceLink = [...card.querySelectorAll("a")].find((a) =>
        (a.getAttribute("href") ?? "").includes("/your-orders/invoice/popover"),
      );
      // innerText statt textContent: die Zeilen (Beschriftung, darunter Wert) tragen das Format
      // biome-ignore lint/performance/useDomNodeTextContent: siehe oben
      return { header: head?.innerText ?? "", popover: invoiceLink?.getAttribute("href") ?? null };
    }),
  );
  const next = await page.getByRole("link", { name: /^(Weiter|Next)/ }).count();
  return { cards: parseCards(raw, since), hasNext: raw.length > 0 && next > 0 };
}

/** Öffnet „Meine Bestellungen“; ist die Sitzung abgelaufen, kommt stattdessen die Anmeldung */
async function openOrders(page: Page, url: string) {
  await page.goto(url, { waitUntil: "domcontentloaded" });
  const heading = page.getByRole("heading", { name: /^(Meine Bestellungen|Your Orders)$/ });
  const signIn = page.locator('form[action*="/ap/signin"]');
  await heading.or(signIn).first().waitFor({ state: "attached", timeout: 20_000 });
  if ((await heading.count()) === 0) throw new LoginRequiredError("Sitzung abgelaufen");
}

/**
 * Filter „wessen Bestellungen“ eines Business-Kontos aus der Vorauswahl der Seite (beim Admin „Alle Bestellungen“);
 * ohne Business-Konto undefined. Nur einmal gelesen, damit jede Seite mit demselben Filter fragt. Fehlt er, ist das
 * ein Fehler: Nur die eigenen Bestellungen abzufragen, ließe beim Admin still Rechnungen aus.
 */
async function readBusinessFilter(page: Page): Promise<string | undefined> {
  await openOrders(page, ORDERS);
  if ((await page.locator('meta[name="ab-yo-csrf-token"]').count()) === 0) return undefined;
  const filter = page.locator("#orderedAndPaidByFilterDropdown");
  // Die Seite lädt den Filter nach; ohne Auswahl wäre sein Wert leer
  const selected = filter.locator('option:checked:not([value=""])');
  await selected.waitFor({ state: "attached", timeout: 20_000 }).catch(() => {
    throw new Error("Business-Konto: Filter „wessen Bestellungen“ nicht gefunden");
  });
  return filter.inputValue();
}

/**
 * Fragt eine Seite Bestellungen so ab, wie es die Seite eines Business-Kontos selbst tut. Die Filter außer Jahr und
 * `orderedBy` sind die, mit denen sie beim ersten Laden fragt (geprüft 2026-12).
 */
async function fetchBusinessOrders(
  page: Page,
  year: number,
  pageNumber: number,
  orderedBy: string,
): Promise<string> {
  const option = (id: string) => ({ id, displayText: id });
  const request = {
    marketplaceId: "marketplaceId",
    sessionId: "sessionId",
    businessId: "businessId",
    pageNumber,
    searchKeyword: "",
    legalEntities: [],
    timeFilterOptions: [],
    filters: {
      time: option(String(year)),
      sortBy: option("yoOrderDate"),
      orderedAndPaidBy: option(orderedBy),
      users: option("yoOrderedByYou"),
      paymentType: option("yoPaidByYou"),
      legalEntities: option("yoAllOrganizations"),
      orderCondition: option("yoAllOrders"),
    },
    isDefaultFilterSelected: false,
    isFirstLoad: false,
  };
  const { status, html } = await page.evaluate(
    async ({ url, request }) => {
      const token = document
        .querySelector('meta[name="anti-csrftoken-a2z"]')
        ?.getAttribute("content");
      if (!token) throw new Error("Token der Seite fehlt");
      try {
        const response = await fetch(url, {
          method: "POST",
          headers: { "anti-csrftoken-a2z": token, "x-requested-with": "XMLHttpRequest" },
          body: new URLSearchParams({ orderHistoryRequestString: JSON.stringify(request) }),
          // Ohne Frist blockierte ein hängender Aufruf den Abruf des Kontos
          signal: AbortSignal.timeout(60_000),
        });
        return { status: response.status, html: await response.text() };
      } catch (error) {
        const timedOut = error instanceof DOMException && error.name === "TimeoutError";
        throw new Error(timedOut ? "Keine Antwort in 60 Sekunden" : "Aufruf fehlgeschlagen");
      }
    },
    { url: BUSINESS_ORDERS, request },
  );
  return checkedHtml(status, html);
}

/** Bestellungen aus dem HTML-Fragment von orderHistory; eine Antwort ohne Liste ist ein Fehler */
async function readBusinessPage(
  page: Page,
  year: number,
  pageNumber: number,
  since: string,
  orderedBy: string,
): Promise<OrderPage> {
  const html = await fetchBusinessOrders(page, year, pageNumber, orderedBy);
  const { raw, hasList, emptyYear, lastPage } = await page.evaluate((html) => {
    const doc = new DOMParser().parseFromString(html, "text/html");
    // Das Fragment ist nicht gerendert, innerText kennt dort keine Zeilen: ein Textknoten je Zeile
    const textLines = (node: Node): string[] =>
      node.nodeType === Node.TEXT_NODE
        ? [node.textContent?.trim() ?? ""].filter(Boolean)
        : [...node.childNodes].flatMap(textLines);
    const section = doc.querySelector("#yourOrderHistorySection");
    const raw = [...(section?.querySelectorAll(".a-box-group") ?? [])]
      // je Bestellung ein Kasten; der erste innere Kasten ist der Kopf mit Datum, Summe und Nummer
      .filter((group) => !group.querySelector(".a-box-group"))
      .map((group) => {
        const head = group.querySelector(".a-box");
        const trigger = group.querySelector('[data-a-popover*="/your-orders/invoice/popover"]');
        const popover: { url?: string } = JSON.parse(
          trigger?.getAttribute("data-a-popover") ?? "{}",
        );
        return {
          header: head ? textLines(head).join("\n") : "",
          popover: popover.url ?? null,
        };
      });
    return {
      raw,
      hasList: section !== null,
      emptyYear: doc.querySelector("#noOrdersMessage") !== null,
      lastPage: doc.querySelector(".a-pagination li.a-last")?.classList.contains("a-disabled"),
    };
  }, html);
  // Leer ist nur ein Jahr mit Hinweis oder eine Seite hinter der letzten; die kommt ohne Hinweis (geprüft 2027-01)
  const emptyAllowed = (emptyYear || pageNumber > 0) && lastPage !== false;
  if (!hasList || (raw.length === 0 && !emptyAllowed)) {
    throw new Error("Antwort ohne Liste der Bestellungen");
  }
  const cards = parseCards(raw, since);
  if (cards.some((card) => card.popover && card.total === undefined && card.date >= since)) {
    throw new Error("Bestellung ohne lesbare Summe: Kopf der Bestellung hat sich geändert");
  }
  // Passt alles auf eine Seite, fehlt „Weiter“ ganz. Fehlt es unter einer vollen Seite, zeigt erst die nächste das Ende.
  return { cards, hasNext: lastPage === undefined ? raw.length >= BUSINESS_PAGE_SIZE : !lastPage };
}

interface AmazonInvoiceData {
  /** Popover der Bestellung; nennt beim Herunterladen den dann gültigen Link */
  popover: string;
  /** Beleg innerhalb der Bestellung, siehe documentKeys */
  key: string;
}

/**
 * HTML einer Antwort. Eine Fehlerseite ist ein Fehler, nicht „noch keine Rechnung“ (#226). Ist die Sitzung
 * abgelaufen, leitet Amazon auf die Anmeldung um, und die kommt mit HTTP 200 (geprüft 2027-01).
 */
function checkedHtml(status: number, html: string): string {
  if (status !== 200) throw new Error(`HTTP ${status}`);
  if (/<form\b[^>]*\/ap\/signin/.test(html)) throw new LoginRequiredError("Sitzung abgelaufen");
  return html;
}

/** Popover einer Bestellung als HTML */
async function loadPopover(fetchFile: BrowserContextForRecipe["fetchFile"], url: string) {
  const { status, bytes } = await fetchFile(url);
  return checkedHtml(status, new TextDecoder().decode(bytes));
}

/**
 * Link eines Belegs aus dem gerade geladenen Popover. Der Link aus dem Auflisten taugt dafür nicht: Bei langen Abrufen
 * liefert er später oft kein PDF mehr (gemeldet 2026-12, #214). Kommt seit dem Auflisten ein Beleg derselben Art dazu,
 * passt die Kennung nicht mehr: ein Fehler statt einer falschen Datei; der nächste Abruf lädt mit neuer Kennung.
 */
function currentPath(html: string, key: string): string {
  const documents = documentLinks(html);
  if (documents.length === 0)
    throw new Error("Keine Rechnung in der Antwort, vielleicht ist die Anmeldung abgelaufen");
  const index = documentKeys(documents.map(({ label }) => label)).indexOf(key);
  const document = documents[index];
  if (!document) throw new Error("Der Beleg steht nicht mehr so in den Rechnungen der Bestellung");
  return document.path;
}

/** Belege einer Bestellung; leer, solange sie keine Rechnung hat */
async function orderInvoices(
  { step, fetchFile, log }: BrowserContextForRecipe,
  { orderId, date, total, popover }: Card,
): Promise<InvoiceRef[]> {
  if (!popover) return [];
  const html = await step("Rechnungen der Bestellung abfragen", () =>
    loadPopover(fetchFile, popover),
  );
  const documents = documentLinks(html);
  if (documents.length === 0) log(`Bestellung vom ${date}: noch keine Rechnung`);
  const keys = documentKeys(documents.map(({ label }) => label));
  return documents.map(({ label }, index) => {
    const key = keys[index]!;
    return {
      // Bestellnummer plus Beschriftung: kommt später eine Gutschrift dazu, bleibt die erste ID gleich
      id: `${orderKey(orderId, date)}/${key}`,
      date,
      // Die Summe der Bestellung gilt nur für eine einzelne Rechnung, nicht für Gutschrift oder Korrektur
      total:
        documents.length === 1 && /^(rechnung|invoice)?[\s\d]*$/i.test(label) ? total : undefined,
      title: `Amazon ${label || "Rechnung"} ${orderId}`,
      data: { popover, key } satisfies AmazonInvoiceData,
    };
  });
}

/** Rechnungen eines Jahres, Seite für Seite */
async function listYear(
  ctx: BrowserContextForRecipe,
  year: number,
  since: string,
  readPage: (pageIndex: number) => Promise<OrderPage>,
): Promise<InvoiceRef[]> {
  const stepName = `Bestellungen ${year} lesen`;
  const invoices: InvoiceRef[] = [];
  for (const pageIndex of Array(MAX_PAGES).keys()) {
    const { cards, hasNext } = await ctx.step(stepName, () => readPage(pageIndex));
    const inPeriod = cards.filter(({ date }) => date >= since);
    for (const card of inPeriod) invoices.push(...(await orderInvoices(ctx, card)));
    // Bestellungen kommen neueste zuerst: ab einer älteren als der Stichtag ist das Jahr fertig
    if (!hasNext || inPeriod.length < cards.length) return invoices;
  }
  return ctx.step(stepName, async () => {
    throw new Error(`Nach ${MAX_PAGES} Seiten kommen noch mehr Bestellungen`);
  });
}

export default defineBrowserRecipe({
  id: "amazon-de",
  name: "Amazon.de",
  version: "1.2.0",
  // Ohne Sitzung leitet Amazon zur Anmeldung um und danach zurück zu den Bestellungen
  loginUrl: ORDERS,

  async isLoggedIn({ page }) {
    await page.goto(ORDERS, { waitUntil: "domcontentloaded" });
    return new URL(page.url()).pathname.startsWith("/your-orders");
  },

  async listInvoices(ctx, { since }) {
    const { page, step } = ctx;
    const businessFilter = await step("Bestellungen öffnen", () => readBusinessFilter(page));
    const thisYear = new Date().getFullYear();
    const years = Array.from(
      { length: thisYear - Number(since.slice(0, 4)) + 1 },
      (_, i) => thisYear - i,
    );
    const invoices: InvoiceRef[] = [];
    for (const year of years) {
      const readPage = (pageIndex: number) =>
        businessFilter !== undefined
          ? readBusinessPage(page, year, pageIndex, since, businessFilter)
          : readPersonalPage(page, year, pageIndex, since);
      invoices.push(...(await listYear(ctx, year, since, readPage)));
    }
    return invoices;
  },

  async download({ step, fetchFile }, invoice) {
    const { popover, key } = invoice.data as AmazonInvoiceData;
    const path = await step("Link der Rechnung holen", async () =>
      currentPath(await loadPopover(fetchFile, popover), key),
    );
    const file = await step("Rechnung herunterladen", () => fetchFile(path));
    if (file.status !== 200) throw new Error(`HTTP ${file.status}`);
    return { bytes: file.bytes, filename: `amazon-${invoice.id.replaceAll("/", "-")}.pdf` };
  },
});
