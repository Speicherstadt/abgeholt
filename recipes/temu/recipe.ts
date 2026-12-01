/**
 * Temu: die Quittung jeder bezahlten Bestellung aus „Deine Bestellungen“. Die Seite lädt die Bestellungen über
 * `/api/bg/aristotle/user_order_list` (beim Scrollen weitere); das Rezept liest diese Antworten mit. Die Quittung
 * steht unter `bgt_order_receipt.html?parent_order_sn=…` („Quittung ansehen“ an der Bestellung) mit Artikeln,
 * Händlern, Versand, Einfuhrabgaben und enthaltener Umsatzsteuer; das Rezept druckt sie als PDF.
 */
import type { Page } from "playwright";
import type { InvoiceRef } from "../../src/recipe/contract.ts";
import { defineBrowserRecipe } from "../../src/recipe/contract.ts";

const BESTELLUNGEN = "https://www.temu.com/bgt_orders.html";
const quittung = (sn: string) =>
  `https://www.temu.com/bgt_order_receipt.html?parent_order_sn=${sn}`;

interface Bestellung {
  parent_order_sn: string;
  parent_order_time: number;
  status_prompt: string;
  price_desc?: { currency?: string; display_amount?: string };
}

interface Liste {
  view_orders?: Bestellung[];
  has_next_page?: boolean;
  has_next?: boolean;
}

/** Unbezahlte und stornierte Bestellungen haben keine Quittung */
export const OHNE_QUITTUNG = /storniert|zahlung ausstehend|unbezahlt|awaiting payment|cancel/i;

/** „23,21“ oder „1.234,56“ → Cent */
export function betragAus(text: string | undefined): number | undefined {
  const m = text?.replace(/\s/g, "").match(/^([\d.]+),(\d{2})$/) ?? text?.match(/^(\d+)\.(\d{2})$/);
  return m ? Number(m[1]!.replace(/\./g, "")) * 100 + Number(m[2]) : undefined;
}

const tag = (sekunden: number) => new Date(sekunden * 1000).toISOString().slice(0, 10);

/** Bestellungen der Seite, beim Scrollen nachgeladen, bis die älteste vor `since` liegt oder keine mehr kommen */
async function bestellungen(page: Page, since: string): Promise<Bestellung[]> {
  const alle: Bestellung[] = [];
  let weitere = true;
  page.on("response", async (r) => {
    if (!r.url().includes("aristotle/user_order_list")) return;
    const liste = (await r.json().catch(() => null)) as Liste | null;
    alle.push(...(liste?.view_orders ?? []));
    weitere = Boolean(liste?.has_next_page ?? liste?.has_next);
  });
  await page.goto(BESTELLUNGEN);
  for (let i = 0; i < 40 && alle.length === 0; i++) await page.waitForTimeout(500);
  if (alle.length === 0)
    throw new Error("Temu zeigt keine Bestellungen (Anmeldung abgelaufen oder Prüfung durch Temu)");
  for (let runde = 0; runde < 60 && weitere; runde++) {
    const aelteste = alle.at(-1);
    if (aelteste && tag(aelteste.parent_order_time) < since) break;
    const vorher = alle.length;
    await page.mouse.wheel(0, 20_000);
    for (let i = 0; i < 16 && alle.length === vorher; i++) await page.waitForTimeout(500);
    if (alle.length === vorher) break;
  }
  return alle;
}

export default defineBrowserRecipe({
  id: "temu",
  name: "Temu",
  version: "1.0.0",
  loginUrl: "https://www.temu.com/login.html",

  async isLoggedIn({ page }) {
    await page.goto(BESTELLUNGEN);
    await page.waitForLoadState("load");
    // Ohne Sitzung leitet Temu auf login.html um
    return new URL(page.url()).pathname === "/bgt_orders.html";
  },

  async listInvoices({ page, step, log }, { since }) {
    const alle = await step("Bestellungen lesen", () => bestellungen(page, since));
    const invoices: InvoiceRef[] = [];
    let ohne = 0;
    for (const b of alle) {
      const date = tag(b.parent_order_time);
      if (date < since) continue;
      if (OHNE_QUITTUNG.test(b.status_prompt)) {
        ohne++;
        continue;
      }
      invoices.push({
        id: b.parent_order_sn,
        date,
        total: betragAus(b.price_desc?.display_amount),
        currency: b.price_desc?.currency || "EUR",
        title: "Temu Bestellung",
      });
    }
    log(`${invoices.length} Bestellungen mit Quittung, ${ohne} unbezahlt oder storniert`);
    return invoices;
  },

  async download({ page, step }, invoice) {
    await step("Quittung öffnen", async () => {
      await page.goto(quittung(invoice.id));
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
