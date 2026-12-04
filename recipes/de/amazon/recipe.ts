/**
 * Amazon.de: Rechnungen der Bestellungen aus „Meine Bestellungen“. Je Bestellung führt der Link
 * „Rechnung“ zu einem Popover mit den Dokumenten (Rechnung, Gutschrift …) als PDF unter
 * /documents/download/<id>/invoice.pdf. Bestellungen ohne Rechnung (Marktplatz-Händler, die noch
 * keine hochgeladen haben) bleiben liegen und kommen bei einem späteren Abruf dran.
 * Eine API gibt es nur für Amazon Business.
 */
import type { InvoiceRef } from "../../../src/recipe/contract.ts";
import { defineBrowserRecipe } from "../../../src/recipe/contract.ts";

const BASE = "https://www.amazon.de";
const ORDERS = `${BASE}/your-orders/orders`;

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

/** „1. November 2026“ → 2026-11-01 */
function isoDate(text: string): string {
  const m = text.match(/(\d{1,2})\.\s*([A-Za-zäÄ]+)\s+(\d{4})/);
  const month = m ? months.indexOf(m[2]!.toLowerCase()) + 1 : 0;
  if (!m || month === 0) return text;
  return `${m[3]}-${String(month).padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
}

/** „1.234,56 €“ → 123456 */
function cents(text: string): number | undefined {
  const m = text.match(/(-?[\d.]+),(\d{2})/);
  return m ? Number(m[1]!.replace(/\./g, "")) * 100 + Number(m[2]) : undefined;
}

interface AmazonInvoiceData {
  path: string;
}

export default defineBrowserRecipe({
  id: "amazon-de",
  name: "Amazon.de",
  version: "1.0.0",
  // Ohne Sitzung leitet Amazon zur Anmeldung um und danach zurück zu den Bestellungen
  loginUrl: ORDERS,

  async isLoggedIn({ page }) {
    await page.goto(ORDERS, { waitUntil: "domcontentloaded" });
    return new URL(page.url()).pathname.startsWith("/your-orders");
  },

  async listInvoices({ page, step, fetchFile, log }, { since }) {
    const invoices: InvoiceRef[] = [];
    const firstYear = Number(since.slice(0, 4));
    for (let year = new Date().getFullYear(); year >= firstYear; year--) {
      for (let pageIndex = 0; pageIndex < 100; pageIndex++) {
        const orders = await step(`Bestellungen ${year} lesen`, async () => {
          await page.goto(`${ORDERS}?timeFilter=year-${year}&page=${pageIndex}`, {
            waitUntil: "domcontentloaded",
          });
          await page
            .getByRole("heading", { name: "Meine Bestellungen" })
            .waitFor({ timeout: 20_000 });
          return page.locator(".order-card").evaluateAll((cards) =>
            cards.map((card) => {
              const head = card.querySelector(".order-header") as HTMLElement | null;
              // innerText statt textContent: die Zeilen (Beschriftung, darunter Wert) tragen das Format
              // biome-ignore lint/performance/useDomNodeTextContent: siehe oben
              const header = head?.innerText ?? "";
              const after = (label: RegExp) =>
                header
                  .split("\n")
                  .map((l) => l.trim())
                  .find((_, i, lines) => i > 0 && label.test(lines[i - 1]!)) ?? "";
              const invoiceLink = [...card.querySelectorAll("a")].find((a) =>
                (a.getAttribute("href") ?? "").includes("/your-orders/invoice/popover"),
              );
              return {
                orderId: header.match(/\d{3}-\d{7}-\d{7}/)?.[0] ?? "",
                date: after(/BESTELLUNG AUFGEGEBEN/i),
                total: after(/^SUMME/i),
                popover: invoiceLink?.getAttribute("href") ?? null,
              };
            }),
          );
        });
        if (orders.length === 0) break;
        let older = false;
        for (const order of orders) {
          const date = isoDate(order.date);
          if (date < since) {
            older = true;
            continue;
          }
          if (!order.orderId || !order.popover) continue;
          const popover = await step("Rechnungen der Bestellung abfragen", () =>
            fetchFile(order.popover!),
          );
          const html = new TextDecoder().decode(popover.bytes);
          const documents = [
            ...html.matchAll(
              /href="(\/documents\/download\/([\w-]+)\/[^"]+\.pdf)"[^>]*>\s*([^<]*?)\s*</g,
            ),
          ];
          if (documents.length === 0) {
            log(`Bestellung vom ${date}: noch keine Rechnung`);
            continue;
          }
          for (const [, path, documentId, label] of documents) {
            invoices.push({
              // Bestellnummer plus Dokument: kommt später eine Gutschrift dazu, bleibt die erste ID gleich
              id: `${order.orderId}/${documentId!.slice(0, 8)}`,
              date,
              total: documents.length === 1 ? cents(order.total) : undefined,
              title: `Amazon ${label || "Rechnung"} ${order.orderId}`,
              data: { path: path!.replace(/&amp;/g, "&") } satisfies AmazonInvoiceData,
            });
          }
        }
        // Bestellungen kommen neueste zuerst: ab einer älteren als der Stichtag ist das Jahr fertig
        if (older) break;
        const next = page.getByRole("link", { name: /^Weiter/ });
        if ((await next.count()) === 0) break;
      }
    }
    return invoices;
  },

  async download({ step, fetchFile }, invoice) {
    const { path } = invoice.data as AmazonInvoiceData;
    const file = await step("Rechnung herunterladen", () => fetchFile(path));
    if (file.status !== 200) throw new Error(`HTTP ${file.status}`);
    return { bytes: file.bytes, filename: `amazon-${invoice.id.replace("/", "-")}.pdf` };
  },
});
