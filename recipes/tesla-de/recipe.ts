/**
 * Tesla: Rechnungen und Gutschriften aus dem Tesla-Konto (tesla.com › Meine Produkte › Verwalten › Dokumente).
 * Die Fahrzeuge kommen aus `/teslaaccount/oxp-bff-api/user-orders` (Bestellnummer RN…), die Dokumente je Fahrzeug aus
 * `/teslaaccount/ownership/oxp-bff-api/documents?rn=…`: Anzahlungs- und Abschlussrechnung, Gutschrift sowie
 * Rechnungen für Premium-Konnektivität, FSD, Pannenhilfe und Upgrades. Das PDF liegt unter
 * `/teslaaccount/ownership/api/files/<contentId>`. Laderechnungen zeigt Tesla nur in der App.
 */
import type { Page } from "playwright";
import type { InvoiceRef } from "../../src/recipe/contract.ts";
import { defineBrowserRecipe } from "../../src/recipe/contract.ts";

const KONTO = "https://www.tesla.com/de_de/teslaaccount";
const API = "https://www.tesla.com/de_de/teslaaccount/ownership";

/** Dokumentarten, die Belege sind; Bestellvereinbarung, Garantie und Auslieferungsbestätigung nicht */
const ARTEN: Record<string, string> = {
  BOOKING_INVOICE: "Anzahlungsrechnung",
  FINAL_INVOICE: "Abschlussrechnung",
  CREDIT_NOTE: "Gutschrift",
};

/** Listen mit Abo-Rechnungen in der Antwort der Dokumente */
const ABOS: Record<string, string> = {
  premiumConnectivityInvoice: "Premium-Konnektivität",
  fsdSubscriptionInvoice: "FSD-Abo",
  roadsideAssistanceInvoice: "Pannenhilfe",
  upgradesInvoiceList: "Upgrade",
};

/** Kürzel der API („my“) als Name („Model Y“) */
const MODELLE: Record<string, string> = {
  my: "Model Y",
  m3: "Model 3",
  ms: "Model S",
  mx: "Model X",
  ct: "Cybertruck",
};

interface Dokument {
  contentId?: string;
  name?: string;
  type?: string;
  invoiceDate?: string;
  date?: string;
  createdDate?: string;
}

interface Dokumente {
  data?: Record<string, unknown> & { documentList?: Dokument[] };
}

/** JSON einer Tesla-API mit der Sitzung, aus der Seite heraus (Tesla prüft dort den Browser) */
async function holen<T>(page: Page, url: string): Promise<T> {
  const r = await page.evaluate(async (u) => {
    const response = await fetch(u, { headers: { Accept: "application/json" } });
    return { status: response.status, json: response.ok ? await response.json() : null };
  }, url);
  if (!r.json) throw new Error(`Tesla: HTTP ${r.status}`);
  return r.json as T;
}

/** Ein Datum aus dem Dokument, sonst null; Tesla nennt es nicht bei allen Arten */
const datumVon = (d: Dokument) =>
  (d.invoiceDate ?? d.date ?? d.createdDate ?? "").slice(0, 10) || null;

export default defineBrowserRecipe({
  id: "tesla-de",
  name: "Tesla (DE)",
  version: "1.0.0",
  loginUrl: "https://www.tesla.com/de_de/teslaaccount",

  async isLoggedIn({ page }) {
    const antwort = page
      .waitForResponse((r) => r.url().includes("oxp-bff-api/user-orders"), { timeout: 30_000 })
      .catch(() => null);
    await page.goto(KONTO);
    // Ohne Sitzung leitet Tesla zur Anmeldung auf auth.tesla.com
    if (new URL(page.url()).host !== "www.tesla.com") return false;
    return (await antwort)?.ok() ?? false;
  },

  async listInvoices({ page, step, log }) {
    await step("Konto öffnen", () => page.goto(KONTO));
    const bestellungen = await step("Fahrzeuge lesen", () =>
      holen<{ data?: { vehicleList?: { rn: string; model?: string }[] } }>(
        page,
        "https://www.tesla.com/teslaaccount/oxp-bff-api/user-orders",
      ),
    );
    const heute = new Date().toISOString().slice(0, 10);
    const invoices: InvoiceRef[] = [];
    for (const fahrzeug of bestellungen.data?.vehicleList ?? []) {
      const dokumente = await step("Dokumente lesen", () =>
        holen<Dokumente>(
          page,
          `${API}/oxp-bff-api/documents?rn=${encodeURIComponent(fahrzeug.rn)}`,
        ),
      );
      const daten = dokumente.data ?? {};
      const belege: { art: string; d: Dokument }[] = [
        ...(daten.documentList ?? [])
          .filter((d) => d.type && ARTEN[d.type])
          .map((d) => ({ art: ARTEN[d.type!]!, d })),
        ...Object.entries(ABOS).flatMap(([feld, art]) =>
          ((daten[feld] as Dokument[] | undefined) ?? []).map((d) => ({ art, d })),
        ),
      ];
      for (const { art, d } of belege) {
        if (!d.contentId) continue;
        invoices.push({
          id: `${fahrzeug.rn}-${d.contentId}`,
          // Ohne Datum am Dokument: der Tag des Abrufs; das echte Datum steht im PDF
          date: datumVon(d) ?? heute,
          title: `Tesla ${MODELLE[fahrzeug.model ?? ""] ?? fahrzeug.model ?? ""} ${art}`.replace(
            /\s+/g,
            " ",
          ),
          data: { rn: fahrzeug.rn, contentId: d.contentId },
        });
      }
    }
    log(
      `${bestellungen.data?.vehicleList?.length ?? 0} Fahrzeuge, ${invoices.length} Rechnungen und Gutschriften`,
    );
    return invoices;
  },

  async download({ step, fetchFile }, invoice) {
    const { rn, contentId } = invoice.data as { rn: string; contentId: string };
    const url = `${API}/api/files/${contentId}?rn=${encodeURIComponent(rn)}&mimetype=application/pdf`;
    const file = await step("Dokument laden", () => fetchFile(url));
    if (file.status !== 200 || !file.contentType.includes("pdf"))
      throw new Error(`Dokument: HTTP ${file.status}`);
    return { bytes: file.bytes, filename: `tesla-${invoice.id}.pdf` };
  },
});
