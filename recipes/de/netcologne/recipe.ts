/**
 * NetCologne (meinekundenwelt.netcologne.de): Rechnungen aus „Meine Rechnungen“. Die Seite liest sie aus der internen
 * API `/api/api/core/invoice/…` mit dem id_token, das sie nach der Anmeldung (sso.netcologne.de) im localStorage ablegt.
 */
import type { Page } from "playwright";
import { defineBrowserRecipe, LoginRequiredError } from "../../../src/recipe/contract.ts";

const HOST = "meinekundenwelt.netcologne.de";
const PAGE_URL = `https://${HOST}/rechnungen`;
const API = "/api/api/core/invoice";

interface Entry {
  invoiceCategory: string;
  amount: string;
  invoice?: { pdf?: string };
}

interface Month {
  date: string;
  invoices: Entry[];
}

/** Öffnet die Rechnungsseite; true, sobald dort ein gültiges Token liegt, false auf der Anmeldeseite. */
async function openInvoices(page: Page): Promise<boolean> {
  await page.goto(PAGE_URL);
  for (const _ of Array.from({ length: 30 })) {
    const url = new URL(page.url());
    // Mit gültiger Sitzung leitet die Anmeldung von selbst zurück; ohne bleibt das Formular stehen
    if (url.pathname === "/cas/login" && (await page.locator("input[type=password]").count())) {
      return false;
    }
    if (url.hostname === HOST && !url.pathname.startsWith("/auth/")) {
      const valid = await page
        .evaluate(() => {
          const part = localStorage.getItem("id_token")?.split(".")[1];
          if (!part) return false;
          const { exp } = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/")));
          return typeof exp === "number" && exp * 1000 > Date.now() + 60_000;
        })
        .catch(() => false);
      if (valid) return true;
    }
    await page.waitForTimeout(1000);
  }
  throw new Error("MeineKundenwelt lädt nicht: weder Rechnungen noch Anmeldung");
}

/** Ruft die API mit dem Token der Seite auf; Dateien kommen als Base64 zurück. */
async function call(page: Page, path: string, binary: boolean) {
  const result = await page.evaluate(
    async ([url, asFile]) => {
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${localStorage.getItem("id_token")}` },
      });
      if (!response.ok) return { status: response.status, body: "" };
      if (!asFile) return { status: response.status, body: await response.text() };
      const bytes = new Uint8Array(await response.arrayBuffer());
      const text = Array.from({ length: Math.ceil(bytes.length / 8192) }, (_, i) =>
        String.fromCharCode(...bytes.subarray(i * 8192, (i + 1) * 8192)),
      );
      return { status: response.status, body: btoa(text.join("")) };
    },
    [`${API}${path}`, binary] as const,
  );
  if (result.status === 401 || result.status === 403) {
    throw new LoginRequiredError("Sitzung abgelaufen");
  }
  if (result.status !== 200) throw new Error(`HTTP ${result.status}`);
  return result.body;
}

function cents(amount: string): number {
  const match = /^(-?)([\d.]+),(\d\d)\s*€$/.exec(amount.trim());
  if (!match) throw new Error("Rechnung ohne lesbaren Betrag");
  const value = Number(`${match[2]?.replaceAll(".", "")}${match[3]}`);
  return match[1] ? -value : value;
}

function toInvoices(months: Month[], since: string) {
  const counts = new Map<string, number>();
  return months.flatMap((month) => {
    if (!/^\d{4}-\d\d-\d\d$/.test(month.date)) throw new Error("Rechnung ohne Datum");
    if (month.date < since) return [];
    return month.invoices.map((entry) => {
      const pdf = entry.invoice?.pdf;
      if (!pdf) throw new Error(`Rechnung vom ${month.date} ohne PDF`);
      if (!entry.invoiceCategory) throw new Error(`Rechnung vom ${month.date} ohne Kategorie`);
      if (!entry.amount) throw new Error(`Rechnung vom ${month.date} ohne Betrag`);
      const key = `${month.date}-${entry.invoiceCategory}`;
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return {
        id: count > 1 ? `${key}-${count}` : key,
        date: month.date,
        total: cents(entry.amount),
        currency: "EUR",
        title: entry.invoiceCategory === "landline" ? "Internet/Telefon" : entry.invoiceCategory,
        data: { pdf },
      };
    });
  });
}

export default defineBrowserRecipe({
  id: "netcologne-de",
  name: "NetCologne",
  version: "1.0.0",
  loginUrl: PAGE_URL,
  hosts: [HOST, "sso.netcologne.de"],

  async isLoggedIn({ page }) {
    return openInvoices(page);
  },

  async listInvoices({ page, step, log }, { since }) {
    await step("Rechnungen öffnen", async () => {
      if (!(await openInvoices(page))) throw new LoginRequiredError("Nicht angemeldet");
    });
    const range = await step(
      "Zeitraum lesen",
      async () =>
        JSON.parse(await call(page, "/meta/range", false)) as { fromYear: number; toYear: number },
    );
    if (!Number.isInteger(range.fromYear) || !Number.isInteger(range.toYear)) {
      throw new Error("Zeitraum der Rechnungen fehlt");
    }
    const months: Month[] = [];
    const firstYear = Math.max(range.fromYear, Number(since.slice(0, 4)));
    const years = Array.from({ length: Math.max(0, range.toYear - firstYear + 1) });
    for (const year of years.map((_, i) => firstYear + i)) {
      const list = await step(
        `Rechnungen ${year} lesen`,
        async () => JSON.parse(await call(page, `/meta/list?year=${year}`, false)) as Month[],
      );
      if (!Array.isArray(list)) throw new Error("Rechnungsliste fehlt");
      months.push(...list);
    }
    const invoices = await step("Rechnungen prüfen", () => toInvoices(months, since));
    log(`${invoices.length} Rechnungen ab ${since}`);
    return invoices;
  },

  async download({ page, step }, invoice) {
    const { pdf } = invoice.data as { pdf: string };
    const body = await step("PDF laden", () =>
      call(page, `/file/${encodeURIComponent(pdf)}`, true),
    );
    const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
    if (!new TextDecoder().decode(bytes.subarray(0, 5)).startsWith("%PDF")) {
      throw new Error("Rechnung ist kein PDF");
    }
    return { bytes, filename: `netcologne-${invoice.id}.pdf` };
  },
});
