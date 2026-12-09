/**
 * freenet Mobilfunk: Monatsrechnungen aus dem Online-Service (Mein Konto › Meine Rechnungen). Die Seite lädt sie
 * über die GraphQL-API `graphql.mobilcom-debitel.services` mit dem Zugriffstoken der Auth0-Sitzung (id.freenet.de),
 * das sie im localStorage ablegt; das PDF liefert `api.md.de` mit demselben Token. Das Token gilt 30 Minuten; beim
 * Öffnen der Seite holt sie mit dem Anmelde-Cookie ein neues.
 */
import type { APIRequestContext, Page } from "playwright";
import { defineBrowserRecipe, type InvoiceRef } from "../../../src/recipe/contract.ts";

const SITE = "https://www.freenet.de";
const INVOICES_PAGE = `${SITE}/onlineservice/meine-rechnungen`;
const LOGIN_HOST = "id.freenet.de";
const GRAPHQL = "https://graphql.mobilcom-debitel.services/cucina";
const PDF_HOST = "api.md.de";

/** Eine Rechnung, wie die GraphQL-API sie liefert (nur die Felder, die das Rezept abfragt) */
export interface FreenetInvoice {
  id?: string | null;
  /** etwa "2026-12-04T00:00:00.000Z" */
  invoiceDate?: string | null;
  /** Bruttobetrag als Text, etwa "7.99" */
  taxIncludedTotal?: string | null;
  documentReferences?:
    | { type?: string | null; url?: string | null; contentType?: string | null }[]
    | null;
}

export interface FreenetInvoiceData {
  /** Adresse des PDFs bei api.md.de */
  pdf: string;
}

const INVOICES_QUERY = `query AbgeholtInvoices($startDate: DateTime, $endDate: DateTime) {
  me {
    billingAccounts {
      invoices(limit: 99, order: DESCENDING, period: {startDate: $startDate, endDate: $endDate}) {
        nodes { id invoiceDate taxIncludedTotal documentReferences { type url contentType } }
      }
    }
  }
}`;

/**
 * Rechnungen ab `since`, je Kennung einmal (eine Rechnung kann an mehreren Kundenkonten hängen). Fehlen einer
 * Rechnung im Zeitraum Kennung, Datum, Betrag oder das PDF, ist das ein Fehler statt einer stillen Lücke.
 */
export function toInvoices(list: FreenetInvoice[], since: string): InvoiceRef[] {
  const invoices = new Map<string, InvoiceRef>();
  for (const [index, i] of list.entries()) {
    const date = /^\d{4}-\d{2}-\d{2}/.exec(i.invoiceDate ?? "")?.[0];
    if (!date) throw new Error(`Rechnung ${index + 1}: kein Datum`);
    if (date < since) continue;
    if (!i.id) throw new Error(`Rechnung vom ${date}: keine Kennung`);
    const amount = Number.parseFloat(i.taxIncludedTotal ?? "");
    if (!Number.isFinite(amount)) throw new Error(`Rechnung vom ${date}: kein Betrag`);
    const pdf = i.documentReferences?.find(
      (d) => d.type === "Rechnung" && d.contentType === "pdf" && d.url,
    )?.url;
    if (!pdf || !isPdfHost(pdf)) throw new Error(`Rechnung vom ${date}: kein PDF`);
    invoices.set(i.id, {
      id: i.id,
      date,
      total: Math.round(amount * 100),
      title: `freenet Rechnung ${date.slice(5, 7)}/${date.slice(0, 4)}`,
      data: { pdf } satisfies FreenetInvoiceData,
    });
  }
  return [...invoices.values()];
}

/** Das Token geht nur an den PDF-Server von freenet, nie an eine andere Adresse aus der Antwort */
function isPdfHost(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.host === PDF_HOST;
  } catch {
    return false;
  }
}

/**
 * Gültiges Zugriffstoken aus dem Auth0-Speicher der Seite; `null`, wenn die Seite auf den Login umleitet oder kein
 * Token ablegt. Die Seite muss dafür geöffnet sein: Erst ihr Skript erneuert ein abgelaufenes Token.
 */
async function readToken(page: Page): Promise<string | null> {
  for (let i = 0; i < 30; i++) {
    if (new URL(page.url()).host === LOGIN_HOST) return null;
    const token = await page
      .evaluate(() => {
        const now = Date.now() / 1000;
        for (const key of Object.keys(localStorage)) {
          if (!key.startsWith("@@auth0spajs@@::") || key.endsWith("::@@user@@")) continue;
          const entry = JSON.parse(localStorage.getItem(key) ?? "null") as {
            body?: { access_token?: string };
            expiresAt?: number;
          } | null;
          // Mit Puffer, damit das Token den ganzen Abruf über hält
          if (entry?.body?.access_token && (entry.expiresAt ?? 0) > now + 120) {
            return entry.body.access_token;
          }
        }
        return null;
      })
      .catch(() => null);
    if (token) return token;
    await page.waitForTimeout(1000);
  }
  return null;
}

async function openAndReadToken(page: Page): Promise<string | null> {
  await page.goto(INVOICES_PAGE);
  return readToken(page);
}

async function graphql<T>(
  request: APIRequestContext,
  token: string,
  query: string,
  variables = {},
) {
  const response = await request.post(GRAPHQL, {
    headers: { authorization: `Bearer ${token}`, accept: "application/json" },
    data: { query, variables },
  });
  if (!response.ok()) throw new Error(`GraphQL: HTTP ${response.status()}`);
  const json = (await response.json()) as { data?: T; errors?: { message?: string }[] };
  if (json.errors?.length) throw new Error(`GraphQL: ${json.errors[0]?.message ?? "Fehler"}`);
  if (!json.data) throw new Error("GraphQL: Antwort ohne Daten");
  return json.data;
}

/** Kurzbeschreibung der Seite für Fehlermeldungen; Texte mit „@“ (die E-Mail des Nutzers) bleiben draußen */
async function describePage(page: Page): Promise<string> {
  const texts = async (role: "heading" | "button" | "alert") =>
    (
      await page
        .getByRole(role)
        .allInnerTexts()
        .catch(() => [])
    )
      .map((t) => t.trim().replace(/\s+/g, " ").slice(0, 80))
      .filter((t) => t && !t.includes("@"))
      .slice(0, 6);
  return [
    `Pfad ${new URL(page.url()).pathname}`,
    `Überschriften ${JSON.stringify(await texts("heading"))}`,
    `Knöpfe ${JSON.stringify(await texts("button"))}`,
    `Hinweise ${JSON.stringify(await texts("alert"))}`,
  ].join("; ");
}

export default defineBrowserRecipe({
  id: "freenet-de",
  name: "freenet",
  version: "1.0.0",
  loginUrl: INVOICES_PAGE,
  hosts: ["www.freenet.de", LOGIN_HOST, "graphql.mobilcom-debitel.services", PDF_HOST],

  async isLoggedIn({ page, context }) {
    const token = await openAndReadToken(page);
    if (!token) return false;
    // Erst die API sagt, ob das Token gilt
    return graphql(context.request, token, "query { me { id } }").then(
      () => true,
      () => false,
    );
  },

  async login({ page, step, hasTotp, totp, mail, ask }, { username, password }) {
    await step("Login-Seite öffnen", async () => {
      await page.goto(INVOICES_PAGE);
      await page.waitForURL((url) => url.host === LOGIN_HOST, { timeout: 20_000 });
    });
    await step("E-Mail-Adresse eingeben", async () => {
      await page.getByRole("textbox", { name: "E-Mail-Adresse" }).fill(username);
      await page.getByRole("button", { name: "Weiter", exact: true }).click();
    });
    await step("Passwort eingeben", async () => {
      const field = page.locator('input[type="password"]');
      await field.waitFor({ timeout: 20_000 }).catch(async () => {
        throw new Error(
          `freenet fragt nicht nach dem Passwort (Captcha?): bitte im Login-Fenster anmelden [${await describePage(page)}]`,
        );
      });
      await field.fill(password);
      await page.getByRole("button", { name: "Weiter", exact: true }).click();
    });
    // Zweiter Faktor, falls am Konto eingerichtet: Auth0 zeigt je Verfahren eine eigene Seite
    await step("Anmeldung abschließen", async () => {
      await page
        .waitForURL((url) => url.host !== LOGIN_HOST || /\/u\/mfa-/.test(url.pathname), {
          timeout: 30_000,
        })
        .catch(() => {});
      const path = new URL(page.url()).pathname;
      if (new URL(page.url()).host === LOGIN_HOST) {
        let code: string;
        if (path.includes("mfa-otp")) {
          if (!hasTotp)
            throw new Error(
              "freenet fragt nach einem Code aus der Authenticator-App: bitte TOTP am Konto hinterlegen",
            );
          code = totp();
        } else if (path.includes("mfa-email")) {
          code = await mail.code({ from: "freenet", label: "Code aus der E-Mail von freenet" });
        } else if (path.includes("mfa-sms") || path.includes("mfa-voice")) {
          code = await ask.code("Code aus der SMS von freenet");
        } else {
          throw new Error(
            `freenet hat die Anmeldung nicht angenommen: bitte im Login-Fenster anmelden [${await describePage(page)}]`,
          );
        }
        await page.getByRole("textbox").first().fill(code);
        await page.getByRole("button", { name: "Weiter", exact: true }).click();
        await page
          .waitForURL((url) => url.host !== LOGIN_HOST, { timeout: 30_000 })
          .catch(async () => {
            throw new Error(
              `freenet hat den Code nicht angenommen: bitte im Login-Fenster anmelden [${await describePage(page)}]`,
            );
          });
      }
      if (!(await readToken(page))) {
        throw new Error(`freenet hat keine Sitzung angelegt [${await describePage(page)}]`);
      }
    });
  },

  async listInvoices({ page, context, step, log }, { since }) {
    const token = await step("Rechnungen öffnen", async () => {
      const t = await openAndReadToken(page);
      if (!t) throw new Error("Nicht bei freenet angemeldet: bitte erneut anmelden");
      return t;
    });
    const list = await step("Rechnungen lesen", async () => {
      const data = await graphql<{
        me?: {
          billingAccounts?: { invoices?: { nodes?: FreenetInvoice[] } | null }[] | null;
        } | null;
      }>(context.request, token, INVOICES_QUERY, {
        startDate: `${since}T00:00:00.000Z`,
        endDate: new Date().toISOString(),
      });
      const accounts = data.me?.billingAccounts;
      if (!Array.isArray(accounts)) throw new Error("Rechnungen: unerwartete Antwort");
      return accounts.flatMap((a) => a.invoices?.nodes ?? []);
    });
    const invoices = toInvoices(list, since);
    log(`${invoices.length} Rechnungen`);
    return invoices;
  },

  async download({ page, context, step }, invoice) {
    const { pdf } = invoice.data as FreenetInvoiceData;
    if (!isPdfHost(pdf)) throw new Error("Rechnung: unerwartete Adresse des PDFs");
    const token = await step("Sitzung lesen", async () => {
      // Das Token aus der Liste kann abgelaufen sein; die Seite liefert ein frisches
      const t = (await readToken(page)) ?? (await openAndReadToken(page));
      if (!t) throw new Error("Nicht bei freenet angemeldet: bitte erneut anmelden");
      return t;
    });
    return step("Rechnung herunterladen", async () => {
      // Das Token geht als Header mit, nie in der Adresse
      const response = await context.request.get(pdf, {
        headers: { authorization: `Bearer ${token}`, accept: "application/pdf" },
      });
      if (!response.ok()) throw new Error(`Rechnung: HTTP ${response.status()}`);
      const bytes = new Uint8Array(await response.body());
      if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") {
        throw new Error("Rechnung: Antwort ist kein PDF");
      }
      return { bytes, filename: `freenet-${invoice.id}.pdf` };
    });
  },
});
