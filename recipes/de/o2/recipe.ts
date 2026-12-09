/**
 * o2 (Telefónica Deutschland): Rechnungen aus „Mein o2“ (Rechnung › Übersicht), für Mobilfunk und o2 Home (DSL). Die
 * Seite lädt sie über JSON-Endpunkte unter www.o2online.de, die nur die Cookies der Sitzung brauchen:
 *
 * - `/ecareng/api/startupinfo`: Kundenkonten und ihre Verträge
 * - `/vt-billing/api/invoiceinfo`: Rechnungen des Kundenkontos, zu dem der Vertrag im Header
 *   `ecareng-selected-subscription` gehört (die letzten 24 Monate)
 * - `/vt-billing/api/billdocument?billNumber=…&documentType=BILL`: das PDF
 *
 * Ohne Sitzung leitet Mein o2 auf login.o2online.de um und die Endpunkte antworten mit 403.
 */
import type { Page } from "playwright";
import {
  type BrowserContextForRecipe,
  defineBrowserRecipe,
  type InvoiceRef,
} from "../../../src/recipe/contract.ts";

const SITE = "https://www.o2online.de";
const SITE_HOST = "www.o2online.de";
const LOGIN_HOST = "login.o2online.de";
const BILLING_PAGE = `${SITE}/ecareng/billing/uebersicht`;
const LOGIN_URL = `https://${LOGIN_HOST}/signin/?goto=${encodeURIComponent(BILLING_PAGE)}`;
const STARTUP_INFO = `${SITE}/ecareng/api/startupinfo`;
const INVOICE_INFO = `${SITE}/vt-billing/api/invoiceinfo`;

/** Antwort von `startupinfo` (nur die Felder, die das Rezept liest) */
export interface O2StartupInfo {
  customerData?: {
    customerInfo?: {
      accountInfos?:
        | {
            subscriptionInfos?: { subscriptionId?: number | string | null }[] | null;
          }[]
        | null;
    } | null;
  } | null;
}

/** Eine Rechnung aus `invoiceinfo` */
export interface O2Invoice {
  /** Bruttobetrag in Euro, etwa 39.99 */
  total?: { amount?: number | null; currency?: string | null } | null;
  /** [Jahr, Monat, Tag] */
  date?: (number | null)[] | null;
  billDocuments?: { billNumber?: string | null; documentType?: string | null }[] | null;
}

/** Antwort von `invoiceinfo` */
export interface O2InvoiceInfo {
  invoices?: O2Invoice[] | null;
}

/**
 * Je Kundenkonto ein Vertrag: Mein o2 liefert die Rechnungen eines Kundenkontos zu jedem seiner Verträge. Fehlt einem
 * Kundenkonto der Vertrag, ist das ein Fehler statt einer stillen Lücke.
 */
export function subscriptionsPerAccount(info: O2StartupInfo): string[] {
  const accounts = info.customerData?.customerInfo?.accountInfos;
  if (!Array.isArray(accounts)) throw new Error("Mein o2: keine Kundenkonten in der Antwort");
  return accounts.map((account, index) => {
    const id = account?.subscriptionInfos?.find((s) => s?.subscriptionId != null)?.subscriptionId;
    if (id == null || !/^\d+$/.test(String(id))) {
      throw new Error(`Kundenkonto ${index + 1}: kein Vertrag`);
    }
    return String(id);
  });
}

/** [2026, 11, 13] → "2026-11-13"; alles andere ist kein Datum */
function isoDate(parts: O2Invoice["date"]): string | null {
  if (!Array.isArray(parts) || parts.length !== 3) return null;
  const [y, m, d] = parts;
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null;
  if ((y as number) < 2000 || (m as number) < 1 || (m as number) > 12) return null;
  if ((d as number) < 1 || (d as number) > 31) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/**
 * Rechnungen ab `since` aus den Antworten von `invoiceinfo`, je Rechnungsnummer einmal. Fehlen einer Rechnung im
 * Zeitraum Datum, Betrag oder das Rechnungsdokument, ist das ein Fehler statt einer stillen Lücke. Gutschriften (ein
 * negativer Betrag) bleiben negativ.
 */
export function toInvoices(answers: O2InvoiceInfo[], since: string): InvoiceRef[] {
  const invoices = new Map<string, InvoiceRef>();
  for (const answer of answers) {
    if (!Array.isArray(answer?.invoices)) throw new Error("Rechnungen: keine Liste in der Antwort");
    for (const [index, invoice] of answer.invoices.entries()) {
      const date = isoDate(invoice?.date);
      if (!date) throw new Error(`Rechnung ${index + 1}: kein Datum`);
      if (date < since) continue;
      const amount = invoice.total?.amount;
      if (typeof amount !== "number" || !Number.isFinite(amount)) {
        throw new Error(`Rechnung vom ${date}: kein Betrag`);
      }
      const currency = invoice.total?.currency;
      if (currency !== "€" && currency !== "EUR") {
        throw new Error(`Rechnung vom ${date}: unbekannte Währung`);
      }
      const doc = (invoice.billDocuments ?? []).find((d) => d?.documentType === "BILL");
      if (!doc) throw new Error(`Rechnung vom ${date}: kein Rechnungsdokument`);
      const id = doc.billNumber?.trim();
      if (!id) throw new Error(`Rechnung vom ${date}: keine Rechnungsnummer`);
      const total = Math.round(amount * 100);
      invoices.set(id, {
        id,
        date,
        total,
        title: `o2 ${total < 0 ? "Gutschrift" : "Rechnung"} ${date.slice(5, 7)}/${date.slice(0, 4)}`,
      });
    }
  }
  return [...invoices.values()];
}

/** Adresse des PDFs einer Rechnung */
export function documentUrl(billNumber: string): string {
  const query = new URLSearchParams({ billNumber, documentType: "BILL" });
  return `${SITE}/vt-billing/api/billdocument?${query}`;
}

/** Dateiname mit der Rechnungsnummer; der Schrägstrich darin wird zum Bindestrich */
export function fileName(billNumber: string): string {
  return `o2-${billNumber.replace(/[^\w-]+/g, "-")}.pdf`;
}

/** JSON-Endpunkt von Mein o2 mit den Cookies der Sitzung; 401/403 heißt abgemeldet */
async function getJson<T>(
  { context }: BrowserContextForRecipe,
  url: string,
  subscription?: string,
): Promise<T> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (subscription) headers["ecareng-selected-subscription"] = subscription;
  const response = await context.request.get(url, { headers, maxRedirects: 0 });
  if (response.status() === 401 || response.status() === 403) {
    throw new Error("Nicht bei o2 angemeldet: bitte erneut anmelden");
  }
  if (response.status() !== 200) throw new Error(`Mein o2: HTTP ${response.status()}`);
  return (await response.json()) as T;
}

/** Lehnt das Cookie-Banner ab, falls es erscheint; es liegt sonst über den Knöpfen */
async function declineCookies(page: Page): Promise<void> {
  const decline = page.getByRole("button", { name: "Verweigern", exact: true });
  await decline
    .waitFor({ timeout: 5000 })
    .then(() => decline.click())
    .catch(() => {});
}

/** Kurzbeschreibung der Login-Seite für Fehlermeldungen, ohne eingegebene Daten */
async function describeLogin(page: Page): Promise<string> {
  const labels = await page
    .locator("label")
    .allInnerTexts()
    .catch(() => []);
  const buttons = await page
    .locator("one-button")
    .allInnerTexts()
    .catch(() => []);
  const clean = (list: string[]) =>
    list
      .map((t) => t.trim().replace(/\s+/g, " ").slice(0, 60))
      .filter((t) => t && !t.includes("@") && !t.includes("|"))
      .slice(0, 6);
  return `Felder ${JSON.stringify(clean(labels))}; Knöpfe ${JSON.stringify(clean(buttons))}`;
}

const onSite = (page: Page) => new URL(page.url()).host === SITE_HOST;

export default defineBrowserRecipe({
  id: "o2-de",
  name: "o2",
  version: "1.0.0",
  loginUrl: LOGIN_URL,
  hosts: [SITE_HOST, LOGIN_HOST],

  async isLoggedIn(ctx) {
    await ctx.page.goto(BILLING_PAGE);
    if (!onSite(ctx.page)) return false;
    const response = await ctx.context.request.get(STARTUP_INFO, {
      headers: { accept: "application/json" },
      maxRedirects: 0,
    });
    if (response.status() === 401 || response.status() === 403) return false;
    // Ein Ausfall ist ein Fehler, keine Abmeldung
    if (response.status() !== 200) throw new Error(`Anmeldung prüfen: HTTP ${response.status()}`);
    return true;
  },

  async login({ page, step, mail }, { username, password }) {
    await step("Login-Seite öffnen", async () => {
      await page.goto(LOGIN_URL);
      await declineCookies(page);
    });
    await step("Nutzername eingeben", async () => {
      await page.getByLabel("Rufnummer, Nutzername oder E-Mail-Adresse").fill(username);
      await page.getByText("Weiter", { exact: true }).click();
    });
    await step("Kennwort eingeben", async () => {
      const field = page.getByLabel("Kennwort", { exact: true });
      await field.waitFor({ timeout: 20_000 }).catch(async () => {
        throw new Error(
          `o2 fragt nicht nach dem Kennwort (Captcha?): bitte im Login-Fenster anmelden [${await describeLogin(page)}]`,
        );
      });
      await field.fill(password);
      await page.getByText("Einloggen", { exact: true }).click();
    });
    await step("Anmeldung abschließen", async () => {
      // Entweder zurück zu Mein o2 oder die Sicherheitsabfrage mit Code per E-Mail
      const sendMail = page.getByText("Jetzt E-Mail senden", { exact: true });
      await Promise.race([
        page.waitForURL((url) => url.host === SITE_HOST, { timeout: 30_000 }),
        sendMail.waitFor({ timeout: 30_000 }),
      ]).catch(() => {});
      if (onSite(page)) return;
      if (!(await sendMail.isVisible())) {
        throw new Error(
          `o2 hat die Anmeldung nicht angenommen: bitte im Login-Fenster anmelden [${await describeLogin(page)}]`,
        );
      }
      await sendMail.click();
      const digits = page.locator('input[inputmode="numeric"]');
      await digits.first().waitFor({ timeout: 20_000 });
      const code = await mail.code({
        from: "o2.de",
        pattern: /\b\d{6}\b/,
        label: "Sicherheitscode aus der E-Mail von o2",
      });
      // Ein Feld je Ziffer; mit der letzten Ziffer schickt o2 den Code selbst ab
      const count = await digits.count();
      if (count !== code.length) {
        throw new Error(`o2 erwartet ${count} Ziffern, der Code hat ${code.length}`);
      }
      for (const [i, digit] of [...code].entries()) await digits.nth(i).fill(digit);
      await page
        .waitForURL((url) => url.host === SITE_HOST, { timeout: 30_000 })
        .catch(async () => {
          const next = page.getByText("Weiter", { exact: true });
          if (await next.isVisible()) await next.click();
          await page
            .waitForURL((url) => url.host === SITE_HOST, { timeout: 30_000 })
            .catch(async () => {
              throw new Error(
                `o2 hat den Code nicht angenommen: bitte im Login-Fenster anmelden [${await describeLogin(page)}]`,
              );
            });
        });
    });
  },

  async listInvoices(ctx, { since }) {
    const { page, step, log } = ctx;
    await step("Rechnungen öffnen", async () => {
      await page.goto(BILLING_PAGE);
      if (!onSite(page)) throw new Error("Nicht bei o2 angemeldet: bitte erneut anmelden");
    });
    const subscriptions = await step("Kundenkonten lesen", async () =>
      subscriptionsPerAccount(await getJson<O2StartupInfo>(ctx, STARTUP_INFO)),
    );
    const answers = await step("Rechnungen lesen", async () => {
      const list: O2InvoiceInfo[] = [];
      for (const subscription of subscriptions) {
        list.push(await getJson<O2InvoiceInfo>(ctx, INVOICE_INFO, subscription));
      }
      return list;
    });
    const invoices = toInvoices(answers, since);
    log(`${invoices.length} Rechnungen`);
    return invoices;
  },

  async download({ step, fetchFile }, invoice) {
    return step("Rechnung herunterladen", async () => {
      const file = await fetchFile(documentUrl(invoice.id));
      if (file.status === 401 || file.status === 403) {
        throw new Error("Nicht bei o2 angemeldet: bitte erneut anmelden");
      }
      if (file.status !== 200) throw new Error(`Rechnung: HTTP ${file.status}`);
      if (new TextDecoder().decode(file.bytes.slice(0, 5)) !== "%PDF-") {
        throw new Error("Rechnung: Antwort ist kein PDF");
      }
      return { bytes: file.bytes, filename: fileName(invoice.id) };
    });
  },
});
