/**
 * Temu: die Quittung jeder bezahlten Bestellung aus „Deine Bestellungen“. Die Seite lädt die Bestellungen über
 * `/api/bg/aristotle/user_order_list` (beim Scrollen weitere); das Rezept liest diese Antworten mit. Die Quittung
 * steht unter `bgt_order_receipt.html?parent_order_sn=…` („Quittung ansehen“ an der Bestellung) mit Artikeln,
 * Händlern, Versand, Einfuhrabgaben und enthaltener Umsatzsteuer; das Rezept druckt sie als PDF.
 */
import type { Page } from "playwright";
import type { InvoiceRef } from "../../../src/recipe/contract.ts";
import { defineBrowserRecipe } from "../../../src/recipe/contract.ts";

const ORDERS = "https://www.temu.com/bgt_orders.html";
const receiptUrl = (sn: string) =>
  `https://www.temu.com/bgt_order_receipt.html?parent_order_sn=${sn}`;

interface Order {
  parent_order_sn: string;
  parent_order_time: number;
  status_prompt: string;
  price_desc?: { currency?: string; display_amount?: string };
}

interface OrderList {
  view_orders?: Order[];
  has_next_page?: boolean;
  has_next?: boolean;
}

/** Unbezahlte und stornierte Bestellungen haben keine Quittung */
export const NO_RECEIPT = /storniert|zahlung ausstehend|unbezahlt|awaiting payment|cancel/i;

/** „23,21“ oder „1.234,56“ → Cent */
export function parseAmount(text: string | undefined): number | undefined {
  const m = text?.replace(/\s/g, "").match(/^([\d.]+),(\d{2})$/) ?? text?.match(/^(\d+)\.(\d{2})$/);
  return m ? Number(m[1]!.replace(/\./g, "")) * 100 + Number(m[2]) : undefined;
}

const isoDay = (seconds: number) => new Date(seconds * 1000).toISOString().slice(0, 10);

/** Bestellungen der Seite, beim Scrollen nachgeladen, bis die älteste vor `since` liegt oder keine mehr kommen */
async function loadOrders(page: Page, since: string): Promise<Order[]> {
  const orders: Order[] = [];
  let hasMore = true;
  page.on("response", async (r) => {
    if (!r.url().includes("aristotle/user_order_list")) return;
    const list = (await r.json().catch(() => null)) as OrderList | null;
    orders.push(...(list?.view_orders ?? []));
    hasMore = Boolean(list?.has_next_page ?? list?.has_next);
  });
  await page.goto(ORDERS);
  for (let i = 0; i < 40 && orders.length === 0; i++) await page.waitForTimeout(500);
  if (orders.length === 0)
    throw new Error("Temu zeigt keine Bestellungen (Anmeldung abgelaufen oder Prüfung durch Temu)");
  for (let round = 0; round < 60 && hasMore; round++) {
    const oldest = orders.at(-1);
    if (oldest && isoDay(oldest.parent_order_time) < since) break;
    const before = orders.length;
    await page.mouse.wheel(0, 20_000);
    for (let i = 0; i < 16 && orders.length === before; i++) await page.waitForTimeout(500);
    if (orders.length === before) break;
  }
  return orders;
}

export default defineBrowserRecipe({
  id: "temu-de",
  name: "Temu (DE)",
  version: "1.0.1",
  loginUrl: "https://www.temu.com/login.html",

  async isLoggedIn({ page }) {
    await page.goto(ORDERS);
    await page.waitForLoadState("load");
    // Ohne Sitzung leitet Temu auf login.html um
    return new URL(page.url()).pathname === "/bgt_orders.html";
  },

  async listInvoices({ page, step, log }, { since }) {
    const orders = await step("Bestellungen lesen", () => loadOrders(page, since));
    const invoices: InvoiceRef[] = [];
    let withoutReceipt = 0;
    for (const b of orders) {
      const date = isoDay(b.parent_order_time);
      if (date < since) continue;
      if (NO_RECEIPT.test(b.status_prompt)) {
        withoutReceipt++;
        continue;
      }
      invoices.push({
        id: b.parent_order_sn,
        date,
        total: parseAmount(b.price_desc?.display_amount),
        currency: b.price_desc?.currency || "EUR",
        title: "Temu Bestellung",
      });
    }
    log(`${invoices.length} Bestellungen mit Quittung, ${withoutReceipt} unbezahlt oder storniert`);
    return invoices;
  },

  async download({ page, step }, invoice) {
    await step("Quittung öffnen", async () => {
      await page.goto(receiptUrl(invoice.id));
      await page.getByText(invoice.id).first().waitFor({ timeout: 30_000 });
    });
    return step("Quittung als PDF drucken", async () => {
      // Die Seite hat eigene Druckregeln (Kopfzeile und Knöpfe weg)
      await page.emulateMedia({ media: "print" });
      // page.pdf() geht nur headless; Abgeholt ruft headless ab
      const pdf = await page.pdf({ format: "A4", printBackground: true });
      await page.emulateMedia({ media: null });
      return { bytes: new Uint8Array(pdf), filename: `temu-${invoice.id}.pdf` };
    });
  },
});
