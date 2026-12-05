/**
 * handyvertrag.de: Rechnungen aus dem Kundenkonto (service.handyvertrag.de › Vertrag › Rechnungen).
 * Die Rechnungsliste zeigt pro Monat eine Gruppe "Rechnung vom DD.MM.YYYY" mit einem Link zum PDF.
 */
import type { Page } from "playwright";
import type { InvoiceRef, InvoiceFile } from "../../../src/recipe/contract.ts";
import { defineBrowserRecipe } from "../../../src/recipe/contract.ts";

const LOGIN_URL = "https://service.handyvertrag.de/";
const INVOICES_URL = "https://service.handyvertrag.de/mytariff/invoice/showAll";

export default defineBrowserRecipe({
  id: "handyvertrag-de",
  name: "handyvertrag.de",
  version: "1.4.0",
  loginUrl: LOGIN_URL,
  hosts: ["service.handyvertrag.de"],

  async isLoggedIn({ page }) {
    await page.goto(INVOICES_URL);
    return page.url().includes("/mytariff/invoice/showAll");
  },

  async listInvoices({ page, step }) {
    await step("Rechnungen öffnen", () => page.goto(INVOICES_URL));

    // 1. Alle Rechnungs-Links mit Datum im DOM sammeln
    const rawLinks = await step("Rechnungs-Links lesen", () =>
      page.evaluate(() => {
        const result: Array<{
          id: string;
          date: string | null;
          title: string;
          url: string;
        }> = [];

        // Finde alle showPDF-Links und ordne jedes zu seiner Gruppe "Rechnung vom DD.MM.YYYY" zu.
        const pdfLinks = document.querySelectorAll<HTMLAnchorElement>(
          'a[href^="/mytariff/invoice/showPDF/"]'
        );

        for (const link of pdfLinks) {
          const href = link.getAttribute("href") ?? "";
          const linkText = (link.textContent ?? "").trim();

          // Einzelverbindungsnachweise überspringen
          if (/Einzelverbindung/i.test(linkText)) continue;

          // Nur echte Rechnungs-Links (Text enthält "Rechnung" oder "PDF" oder ist leer)
          if (linkText && !/Rechnung/i.test(linkText) && !/PDF/i.test(linkText)) {
            continue;
          }

          // Gehe im DOM nach oben, bis wir ein Element mit dem Gruppentext finden
          let date: string | null = null;
          let el: Element | null = link;
          while (el && el !== document.body) {
            const text = el.textContent ?? "";
            const match = text.match(/Rechnung vom (\d{2}\.\d{2}\.\d{4})/);
            if (match) {
              date = match[1];
              break;
            }
            el = el.parentElement;
          }
          if (!date) continue;

          const iso = date.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
          const dateIso = iso ? `${iso[3]}-${iso[2]}-${iso[1]}` : null;
          const pdfId = href.split("/").pop() ?? "";

          result.push({
            id: `${dateIso}-${pdfId}`,
            date: dateIso,
            title: `handyvertrag.de Rechnung vom ${date}`,
            url: href,
          });
        }

        return result;
      })
    );

    // 2. Jeden Link prüfen: Nur echte PDFs übernehmen (Links die auf HTML umleiten, überspringen)
    const invoices: Array<{
      id: string;
      date: string | null;
      title: string;
      data: { url: string };
    }> = [];

    for (const raw of rawLinks) {
      if (!raw.date) continue;
      const fullUrl = `https://service.handyvertrag.de${raw.url}`;

      try {
        const response = await page.request.fetch(fullUrl);
        const contentType = (response.headers()["content-type"] || "").toLowerCase();
        if (!contentType.includes("application/pdf")) continue;
      } catch {
        continue;
      }

      invoices.push({
        id: raw.id,
        date: raw.date,
        title: raw.title,
        data: { url: raw.url },
      });
    }

    return invoices as InvoiceRef[];
  },

  async download({ step, fetchFile }, invoice) {
    const { url } = invoice.data as { url: string };
    const fullUrl = url.startsWith("http")
      ? url
      : `https://service.handyvertrag.de${url}`;
    const file = await step("Rechnung herunterladen", () => fetchFile(fullUrl));
    if (file.status !== 200) {
      throw new Error(`Rechnung: HTTP ${file.status}`);
    }
    return { bytes: file.bytes, filename: `handyvertrag-${invoice.date}.pdf` };
  },
});