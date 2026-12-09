/**
 * Peugeot: Rechnungen der vernetzten Dienste (Connect One, Connect Plus …) aus dem Services Store, Bereich „My account“
 * (account.services-store.peugeot.com/myaccountpeugeot, eine Salesforce-Community für alle Länder). Anmeldung über die
 * Peugeot-ID (id-dcr.peugeot.com, Gigya). Die Seite holt Liste und PDF über Aura-Aktionen des Komponents
 * `SAMS_LCC009_MyInvoices`: `getMyInvoices` liefert die Liste, `getInvoicePDF` das PDF als Base64.
 */
import type { APIRequestContext, BrowserContext, Page } from "playwright";
import { defineBrowserRecipe, type InvoiceRef } from "../../../src/recipe/contract.ts";

const ACCOUNT_HOST = "account.services-store.peugeot.com";
const HOME = `https://${ACCOUNT_HOST}/myaccountpeugeot/s/`;
/** Startet die Anmeldung bei der Peugeot-ID; mit gültiger Sitzung leitet sie ohne Formular zurück */
const SSO = `https://${ACCOUNT_HOST}/myaccountpeugeot/services/auth/sso/AP_SAMS`;
const AURA = `https://${ACCOUNT_HOST}/myaccountpeugeot/s/sfsites/aura`;
const ID_HOST = "id-dcr.peugeot.com";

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
];

/** „10.11.2026“ oder „10/11/2026“ als JJJJ-MM-TT; sonst null */
export function parseDate(text: string | undefined): string | null {
  const m = /^\s*(\d{1,2})[./-](\d{1,2})[./-](\d{4})\s*$/.exec(text ?? "");
  if (!m) return null;
  const [, day, month, year] = m;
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
  return { total: /[-−]/.test(text) ? -total : total, currency };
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

/** Antwort einer Aura-Anfrage: ein Rückgabewert je Aktion; Fehler des Frameworks als Meldung ohne Inhalte */
export function auraReturnValue(body: string): unknown {
  const text = body.replace(/^\s*while\(1\);/, "").trim();
  if (text.startsWith("*/") || text.endsWith("/*ERROR*/")) {
    throw new Error("Peugeot: session expired or page updated, please fetch again");
  }
  let json: { actions?: { state?: string; returnValue?: unknown }[] };
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error("Peugeot: unexpected answer");
  }
  const action = json.actions?.[0];
  if (action?.state !== "SUCCESS") {
    throw new Error(`Peugeot: action ${action?.state ?? "missing"}`);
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
  action: "getInvoicePDF",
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
  return auraReturnValue(await response.text());
}

/**
 * Öffnet „My account“ und liest die Rechnungen aus der Anfrage, mit der die Seite sie selbst lädt; merkt sich deren
 * Aura-Felder für die PDFs.
 */
async function openAccount(page: Page): Promise<PeugeotInvoice[]> {
  const loaded = page.waitForResponse((r) => r.url().includes("MyInvoices.getMyInvoices=1"), {
    timeout: 60_000,
  });
  // Ohne Antwort bleibt die Ablehnung nicht unbehandelt
  loaded.catch(() => {});
  await page.goto(HOME);
  if (new URL(page.url()).host !== ACCOUNT_HOST) {
    throw new Error("Not signed in to Peugeot: please log in again");
  }
  const response = await loaded.catch(() => {
    throw new Error("Peugeot: the invoice list did not load");
  });
  const form = new URLSearchParams(response.request().postData() ?? "");
  const session = {
    context: form.get("aura.context") ?? "",
    token: form.get("aura.token") ?? "",
    pageURI: form.get("aura.pageURI") ?? "/myaccountpeugeot/s/",
  };
  if (!session.context || !session.token) throw new Error("Peugeot: no session token on the page");
  sessions.set(page.context(), session);
  const list = auraReturnValue(await response.text());
  if (!Array.isArray(list)) throw new Error("Invoices: unexpected answer");
  return list as PeugeotInvoice[];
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

/** Wartet, bis die Anmeldung zurück in „My account“ führt */
const backInAccount = (page: Page, timeout: number) =>
  page
    .waitForURL(
      (url) => url.host === ACCOUNT_HOST && url.pathname.startsWith("/myaccountpeugeot/s"),
      {
        timeout,
      },
    )
    .then(
      () => true,
      () => false,
    );

export default defineBrowserRecipe({
  id: "peugeot",
  name: "Peugeot",
  version: "1.0.0",
  loginUrl: SSO,
  hosts: [ACCOUNT_HOST, ID_HOST],

  async isLoggedIn({ page }) {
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
      // „Keep me logged-in“: die Anmeldung gilt dann länger als 30 Tage
      await page.locator("#gigya-checkbox-remember").check({ force: true });
      await page.locator('input[type="submit"]:visible').first().click();
    });
    await step("Wait for account", async () => {
      if (await backInAccount(page, 45_000)) return;
      const challenge = page
        .frameLocator('iframe[src*="recaptcha/api2/bframe"]')
        .locator("body")
        .isVisible()
        .catch(() => false);
      if (await challenge) {
        throw new Error("Peugeot shows a captcha: please log in in the login window");
      }
      throw new Error(
        `Peugeot did not accept the sign-in: please log in in the login window [${await describeLogin(page)}]`,
      );
    });
  },

  async listInvoices({ page, step, log }, { since }) {
    const list = await step("Read invoices", () => openAccount(page));
    const invoices = toInvoices(list, since);
    log(`${list.length} invoices listed, ${invoices.length} since ${since}`);
    return invoices;
  },

  async download({ page, context, step }, invoice) {
    const { zuoraId } = invoice.data as { zuoraId: string };
    if (!sessions.has(context)) await step("Open account", () => openAccount(page));
    const session = sessions.get(context)!;
    return step("Download invoice", async () => {
      const base64 = await callInvoiceAction(context.request, session, "getInvoicePDF", {
        invoiceID: zuoraId,
      });
      return { bytes: pdfFromBase64(base64), filename: `peugeot-${invoice.id}.pdf` };
    });
  },
});
