/**
 * Peugeot: Rechnungen der vernetzten Dienste (Connect One, Connect Plus …) aus dem Services Store, Bereich „My account“
 * (account.services-store.peugeot.com/myaccountpeugeot, eine Salesforce-Community für alle Länder). Anmeldung über die
 * Peugeot-ID (id-dcr.peugeot.com, Gigya). Die Seite holt Liste und PDF über Aura-Aktionen des Komponents
 * `SAMS_LCC009_MyInvoices`: `getMyInvoices` liefert die Liste, `getInvoicePDF` das PDF als Base64. Das Rezept ruft sie
 * mit dem Sitzungstoken der Seite selbst auf.
 */
import type { APIRequestContext, BrowserContext, Page } from "playwright";
import {
  defineBrowserRecipe,
  type InvoiceRef,
  LoginRequiredError,
} from "../../../src/recipe/contract.ts";

const ACCOUNT_HOST = "account.services-store.peugeot.com";
const HOME = `https://${ACCOUNT_HOST}/myaccountpeugeot/s/`;
/** Startet die Anmeldung bei der Peugeot-ID; mit gültiger Sitzung leitet sie ohne Formular zurück */
const SSO = `https://${ACCOUNT_HOST}/myaccountpeugeot/services/auth/sso/AP_SAMS`;
const AURA = `https://${ACCOUNT_HOST}/myaccountpeugeot/s/sfsites/aura`;
const ID_HOST = "id-dcr.peugeot.com";
/** Zwischenstation der Anmeldung zwischen „My account“ und der Peugeot-ID */
const IDP_HOST = "idpcvs.peugeot.com";
/** Fehler des Aura-Frameworks: abgelaufene Sitzung oder ein anderer Fehler auf dem Server; ein neuer Versuch hilft oft */
export const AURA_ERROR = "Peugeot: server error or expired session, please fetch again";

/** Eine Rechnung, wie `getMyInvoices` sie liefert */
export interface PeugeotInvoice {
  /** „N°12345678“ */
  invoicenumber?: string;
  /** „10.11.2026“, Tag zuerst */
  invoicedate?: string;
  /** „€12“: Währungszeichen und ganzer Teil */
  totalInteger?: string;
  /** „.00“ */
  totalDecimal?: string;
  /** Kennung bei Zuora, Parameter für das PDF */
  zuoraId?: string;
}

/** Felder einer Aura-Anfrage der Seite, die jede weitere Aktion braucht (Sitzungstoken, Framework-Stand) */
export interface AuraSession {
  context: string;
  token: string;
  pageURI: string;
}

/** Ein Aura-Aufruf je Browserkontext, abgelesen an der Anfrage, mit der die Seite selbst die Rechnungen lädt */
const sessions = new WeakMap<BrowserContext, AuraSession>();

const CURRENCIES: [RegExp, string][] = [
  [/€|EUR/, "EUR"],
  [/£|GBP/, "GBP"],
  [/CHF/, "CHF"],
  [/zł|PLN/, "PLN"],
  [/Kč|CZK/, "CZK"],
  [/Ft|HUF/, "HUF"],
  [/lei|RON/, "RON"],
  [/SEK/, "SEK"],
  [/DKK/, "DKK"],
  [/NOK/, "NOK"],
];

/** „10.11.2026“, „10/11/2026“, „10. 11. 2026“ oder „2026. 11. 10.“ als JJJJ-MM-TT; sonst null */
export function parseDate(text: string | undefined): string | null {
  const value = (text ?? "").trim();
  const dayFirst = /^(\d{1,2})[./-]\s?(\d{1,2})[./-]\s?(\d{4})$/.exec(value);
  const yearFirst = /^(\d{4})\.\s?(\d{1,2})\.\s?(\d{1,2})\.?$/.exec(value);
  if (!dayFirst && !yearFirst) return null;
  const [day, month, year] = dayFirst
    ? [dayFirst[1], dayFirst[2], dayFirst[3]]
    : [yearFirst![3], yearFirst![2], yearFirst![1]];
  const iso = `${year}-${month!.padStart(2, "0")}-${day!.padStart(2, "0")}`;
  const check = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(check.getTime()) || check.toISOString().slice(0, 10) !== iso ? null : iso;
}

/** „€12“ und „.00“ als Cent und Währung; null ohne Ziffern im ganzen Teil */
export function parseAmount(
  integer: string | undefined,
  decimal: string | undefined,
): { total: number; currency: string | null } | null {
  const whole = (integer ?? "").replace(/\D/g, "");
  if (!whole) return null;
  const cents = (decimal ?? "").replace(/\D/g, "").padEnd(2, "0").slice(0, 2);
  const text = `${integer ?? ""}${decimal ?? ""}`;
  const total = Number(whole) * 100 + Number(cents);
  const currency = CURRENCIES.find(([pattern]) => pattern.test(text))?.[1] ?? null;
  // Minus nur vor der ersten Ziffer: „CHF 15.-“ ist ein Betrag ohne Rappen, keine Gutschrift
  const negative = /^[^\d]*[-−]/.test(integer ?? "");
  return { total: negative ? -total : total, currency };
}

/**
 * Rechnungen ab `since`. Fehlen einer Rechnung Nummer, lesbares Datum, Betrag, Währung oder die Zuora-Kennung für das
 * PDF, ist das ein Fehler statt einer stillen Lücke; Rechnungen vor `since` werden übersprungen.
 */
export function toInvoices(list: PeugeotInvoice[], since: string): InvoiceRef[] {
  const invoices: InvoiceRef[] = [];
  for (const [index, i] of list.entries()) {
    const date = parseDate(i.invoicedate);
    if (!date) throw new Error(`Invoice ${index + 1}: no date`);
    if (date < since) continue;
    const number = (i.invoicenumber ?? "").replace(/^\s*N\s*°\s*/i, "").trim();
    if (!number) throw new Error(`Invoice from ${date}: no number`);
    const amount = parseAmount(i.totalInteger, i.totalDecimal);
    if (!amount) throw new Error(`Invoice from ${date}: no amount`);
    if (!amount.currency) throw new Error(`Invoice from ${date}: unknown currency`);
    if (!i.zuoraId) throw new Error(`Invoice from ${date}: no document ID`);
    invoices.push({
      id: number,
      date,
      total: amount.total,
      ...(amount.currency === "EUR" ? {} : { currency: amount.currency }),
      title: `Peugeot invoice ${number}`,
      data: { zuoraId: i.zuoraId },
    });
  }
  return invoices;
}

type AuraAnswer = { actions?: { id?: string; state?: string; returnValue?: unknown }[] };

function parseAnswer(text: string): AuraAnswer {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("Peugeot: unexpected answer");
  }
}

/**
 * Rückgabewert der Aktion `id` aus der Antwort einer Aura-Anfrage; Fehler des Frameworks als Meldung ohne Inhalte
 */
export function auraReturnValue(body: string, id: string): unknown {
  const text = body.replace(/^\s*while\(1\);/, "").trim();
  if (text.startsWith("*/") || text.endsWith("/*ERROR*/")) {
    throw new Error(AURA_ERROR);
  }
  const action = parseAnswer(text).actions?.find((a) => a.id === id);
  if (action?.state !== "SUCCESS") {
    // Ohne Sitzung antwortet Aura auch so, ohne die Fehlerhülle
    throw new Error(`${AURA_ERROR} (action ${action?.state ?? "missing"})`);
  }
  return action.returnValue;
}

/** Rückgabe von `getInvoicePDF` als PDF-Bytes; alles andere ist ein Fehler */
export function pdfFromBase64(value: unknown): Uint8Array {
  if (typeof value !== "string" || !value) throw new Error("Invoice: no PDF");
  const bytes = new Uint8Array(Buffer.from(value, "base64"));
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-")
    throw new Error("Invoice: not a PDF");
  return bytes;
}

/** Ruft eine Aktion von `SAMS_LCC009_MyInvoices` mit den Feldern der Seite auf */
export async function callInvoiceAction(
  request: APIRequestContext,
  session: AuraSession,
  action: "getMyInvoices" | "getInvoicePDF",
  params: Record<string, string>,
): Promise<unknown> {
  const message = JSON.stringify({
    actions: [
      {
        id: "1;a",
        descriptor: `apex://SAMS_LCC009_MyInvoices/ACTION$${action}`,
        callingDescriptor: "markup://c:SAMS_PA_LC006_MyInvoices",
        params,
      },
    ],
  });
  const response = await request.post(`${AURA}?r=1&other.SAMS_LCC009_MyInvoices.${action}=1`, {
    form: {
      message,
      "aura.context": session.context,
      "aura.pageURI": session.pageURI,
      "aura.token": session.token,
    },
  });
  if (!response.ok()) throw new Error(`Peugeot: HTTP ${response.status()}`);
  return auraReturnValue(await response.text(), "1;a");
}

/**
 * Öffnet „My account“ und liest Sitzungstoken und Framework-Stand aus der Anfrage, mit der die Seite selbst die
 * Rechnungen lädt. Die Antwort darauf liest das Rezept nicht: Salesforce lädt die Seite manchmal neu, dann ist sie
 * nicht mehr lesbar.
 */
async function openAccount(page: Page): Promise<AuraSession> {
  const sent = page.waitForRequest((r) => r.url().includes("MyInvoices.getMyInvoices=1"), {
    timeout: 60_000,
  });
  // Ohne Anfrage bleibt die Ablehnung nicht unbehandelt
  sent.catch(() => {});
  await page.goto(HOME);
  if (!isAccountPage(new URL(page.url()))) {
    throw new LoginRequiredError("Not signed in to Peugeot: please log in again");
  }
  const request = await sent.catch(() => {
    throw new Error("Peugeot: the invoice list did not load");
  });
  const form = new URLSearchParams(request.postData() ?? "");
  const session = {
    context: form.get("aura.context") ?? "",
    token: form.get("aura.token") ?? "",
    pageURI: form.get("aura.pageURI") ?? "/myaccountpeugeot/s/",
  };
  if (!session.context || !session.token) throw new Error("Peugeot: no session token on the page");
  sessions.set(page.context(), session);
  return session;
}

/** Schließt das Cookie-Banner von Peugeot, falls es die Seite verdeckt (lehnt alle optionalen Cookies ab) */
async function rejectCookies(page: Page) {
  const reject = page.locator("#_psaihm_refuse_all");
  if (
    await reject.waitFor({ timeout: 5000 }).then(
      () => true,
      () => false,
    )
  ) {
    await reject.click().catch(() => {});
  }
}

/** Kurzbeschreibung der Login-Seite für Fehlermeldungen; Texte mit „@“ (die E-Mail) bleiben draußen */
async function describeLogin(page: Page): Promise<string> {
  const errors = (
    await page
      .locator(".gigya-error-msg-active, .gigya-form-error-msg:visible")
      .allInnerTexts()
      .catch(() => [])
  )
    .map((t) => t.trim().replace(/\s+/g, " ").slice(0, 120))
    .filter((t) => t && !t.includes("@"));
  const inputs = await page
    .locator("input:visible")
    .evaluateAll((list) =>
      list.map((i) => `${(i as HTMLInputElement).type}:${(i as HTMLInputElement).name}`),
    )
    .catch(() => []);
  return [
    `host ${new URL(page.url()).host}`,
    `errors ${JSON.stringify(errors)}`,
    `inputs ${JSON.stringify(inputs)}`,
  ].join("; ");
}

/** Eine Seite von „My account“, nicht die Anmeldung (`/services/auth/…`, `/s/login/…`) */
export function isAccountPage(url: URL): boolean {
  return (
    url.host === ACCOUNT_HOST &&
    /^\/myaccountpeugeot\/s(\/|$)/.test(url.pathname) &&
    !url.pathname.startsWith("/myaccountpeugeot/s/login")
  );
}

/** Wartet, bis die Anmeldung zurück in „My account“ führt */
const backInAccount = (page: Page, timeout: number) =>
  page.waitForURL(isAccountPage, { timeout }).then(
    () => true,
    () => false,
  );

export default defineBrowserRecipe({
  id: "peugeot",
  name: "Peugeot",
  version: "1.0.0",
  loginUrl: SSO,
  hosts: [ACCOUNT_HOST, IDP_HOST, ID_HOST, "login.stellantis.com"],

  async isLoggedIn({ page }) {
    // Mitten in der Anmeldung (Login-Fenster) nicht neu starten, nur abwarten, ob sie in „My account“ ankommt
    const host = page.url().startsWith("https://") ? new URL(page.url()).host : "";
    if (host === IDP_HOST || host === ID_HOST) return backInAccount(page, 30_000);
    // Mit gültiger Peugeot-ID-Sitzung leitet die Anmeldung ohne Formular zurück
    await page.goto(SSO);
    return backInAccount(page, 30_000);
  },

  async login({ page, step }, { username, password }) {
    await step("Open login page", async () => {
      await page.goto(SSO);
      await page.waitForURL((url) => url.host === ID_HOST, { timeout: 30_000 });
      await rejectCookies(page);
    });
    await step("Enter credentials", async () => {
      // Feldnamen statt Beschriftungen: die Seite folgt der Sprache des Landes
      await page.locator('input[name="username"]:visible').fill(username);
      await page.locator('input[name="password"]:visible').fill(password);
      // „Keep me logged-in“ bleibt aus: die Login-Cookies laufen mit und ohne Häkchen gleich lange (30 Tage); die Sitzung endet trotzdem nach Stunden
      await page.locator('input[type="submit"]:visible').first().click();
    });
    await step("Wait for account", async () => {
      if (await backInAccount(page, 45_000)) return;
      // Die Rätsel-Ebene von reCAPTCHA liegt immer im DOM, sichtbar wird sie erst mit einer Aufgabe
      const challenge = await page
        .locator('iframe[src*="recaptcha/api2/bframe"]')
        .first()
        .isVisible()
        .catch(() => false);
      if (challenge) {
        throw new Error("Peugeot shows a captcha: please log in in the login window");
      }
      throw new Error(
        `Peugeot did not accept the sign-in: please log in in the login window [${await describeLogin(page)}]`,
      );
    });
  },

  async listInvoices({ page, context, step, log }, { since }) {
    const session = await step("Open account", () => openAccount(page));
    const list = await step("Read invoices", async () => {
      const value = await callInvoiceAction(context.request, session, "getMyInvoices", {});
      if (!Array.isArray(value)) throw new Error("Invoices: unexpected answer");
      return value as PeugeotInvoice[];
    });
    const invoices = await step("Check invoices", () => toInvoices(list, since));
    log(`${list.length} invoices listed, ${invoices.length} since ${since}`);
    return invoices;
  },

  async download({ page, context, step }, invoice) {
    const { zuoraId } = invoice.data as { zuoraId: string };
    const fetchPdf = async () => {
      if (!sessions.has(context)) await step("Open account", () => openAccount(page));
      return step("Download invoice", async () => {
        const session = sessions.get(context)!;
        const base64 = await callInvoiceAction(context.request, session, "getInvoicePDF", {
          invoiceID: zuoraId,
        });
        return { bytes: pdfFromBase64(base64), filename: `peugeot-${invoice.id}.pdf` };
      });
    };
    try {
      return await fetchPdf();
    } catch (error) {
      // Nur bei einem Aura-Fehler (etwa abgelaufenes Token oder Sitzung): Seite neu laden, mit frischen Feldern wiederholen
      if (!(error instanceof Error && error.message.includes(AURA_ERROR))) throw error;
      sessions.delete(context);
      return fetchPdf();
    }
  },
});
