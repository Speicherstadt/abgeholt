/**
 * Proton (VPN, Mail, Pass, Drive): Rechnungen aus dem Proton-Konto, Abonnement › Rechnungen. Die
 * Seite lädt die Liste aus /api/payments/v5/invoices; das PDF liefert /api/payments/v5/invoices/<ID>.
 * Die API verlangt die Kopfzeilen der Web-App (Sitzungs-UID, App-Version): Das Rezept liest sie aus
 * der Anfrage, die die Seite selbst stellt.
 */
import type { Page } from "playwright";
import { defineBrowserRecipe } from "../../../src/recipe/contract.ts";

const ACCOUNT = "https://account.proton.me";
const SUBSCRIPTION = `${ACCOUNT}/vpn/subscription#invoices`;
const PAGE_SIZE = 50;

interface ProtonInvoice {
  ID: string;
  State: number;
  Currency: string;
  AmountCharged: number;
  CreateTime: number;
}

interface InvoiceList {
  Code: number;
  Total: number;
  Invoices: ProtonInvoice[];
}

/** Kopfzeilen der Web-App, aus ihrer eigenen Anfrage an die Rechnungsliste gelesen. */
let apiHeaders: Record<string, string> | null = null;

function pickHeaders(headers: Record<string, string>): Record<string, string> {
  const picked: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers)) {
    if (name.startsWith("x-pm-")) picked[name] = value;
  }
  return picked;
}

/** Öffnet die Abonnement-Seite und merkt sich die Kopfzeilen der Rechnungsliste. */
async function captureApi(page: Page): Promise<InvoiceList> {
  const request = page.waitForRequest(
    (req) => new URL(req.url()).pathname === "/api/payments/v5/invoices",
    { timeout: 30_000 },
  );
  await page.goto(SUBSCRIPTION);
  const req = await request;
  apiHeaders = pickHeaders(await req.allHeaders());
  const response = await req.response();
  if (!response) throw new Error("No response for the invoice list");
  return (await response.json()) as InvoiceList;
}

function toRef(invoice: ProtonInvoice) {
  return {
    id: invoice.ID,
    date: new Date(invoice.CreateTime * 1000).toISOString().slice(0, 10),
    total: invoice.AmountCharged,
    currency: invoice.Currency,
    title: "Proton subscription",
  };
}

export default defineBrowserRecipe({
  id: "proton",
  name: "Proton",
  version: "1.0.0",
  loginUrl: `${ACCOUNT}/vpn/login`,
  hosts: ["account.proton.me"],

  async isLoggedIn({ page }) {
    await page.goto(`${ACCOUNT}/vpn/subscription`);
    await page.waitForLoadState("networkidle").catch(() => undefined);
    // Ohne Sitzung landet die App auf /login (oder /vpn/login, /switch)
    const path = new URL(page.url()).pathname;
    return path.includes("/subscription");
  },

  async listInvoices({ page, step, context }, { since }) {
    const first = await step("Open invoices", () => captureApi(page));
    const all = [...first.Invoices];
    for (let pageNo = 1; all.length < first.Total && pageNo < 40; pageNo++) {
      const next = await step("Read more invoices", async () => {
        const url =
          `${ACCOUNT}/api/payments/v5/invoices?Page=${pageNo}&PageSize=${PAGE_SIZE}` +
          "&Owner=0&Document=invoice";
        const res = await context.request.get(url, { headers: apiHeaders ?? {} });
        if (!res.ok()) throw new Error(`Invoice list: HTTP ${res.status()}`);
        return (await res.json()) as InvoiceList;
      });
      if (next.Invoices.length === 0) break;
      all.push(...next.Invoices);
    }
    // State 1 = bezahlt; offene oder stornierte Rechnungen auslassen
    return all
      .filter((invoice) => invoice.State === 1)
      .map(toRef)
      .filter((ref) => ref.date >= since);
  },

  async download({ page, step, context }, invoice) {
    if (!apiHeaders) await step("Open invoices", () => captureApi(page));
    const tried: string[] = [];
    for (const version of ["v5", "v4"]) {
      const res = await step("Download invoice", () =>
        context.request.get(`${ACCOUNT}/api/payments/${version}/invoices/${invoice.id}`, {
          headers: apiHeaders ?? {},
        }),
      );
      const type = res.headers()["content-type"] ?? "";
      if (res.ok() && type.includes("pdf")) {
        const bytes = new Uint8Array(await res.body());
        return { bytes, filename: `proton-invoice-${invoice.id}.pdf` };
      }
      tried.push(`${version}: ${res.status()} ${type} ${(await res.text()).slice(0, 80)}`);
    }
    throw new Error(`Invoice PDF not available (${tried.join("; ")})`);
  },
});
