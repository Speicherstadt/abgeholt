/**
 * Bambu Lab EU Store (eu.store.bambulab.com): Rechnungen und Gutschriften aus „Meine Bestellungen“. Die Seite lädt die
 * Bestellungen über die Store-API (`/mall-order/user/info/my/order/list`); jede Bestellung nennt ihre Rechnungen als
 * signierte PDF-Links (`invoice[].url`, Art 1 Rechnung, Art 3 Gutschrift). Die API braucht die Kopfzeilen der Seite
 * (Anmeldung, Region): Das Rezept übernimmt sie aus der Anfrage der Seite und blättert damit weiter.
 */
import type { Page, Request } from "playwright";
import type { InvoiceRef } from "../../src/recipe/contract.ts";
import { defineBrowserRecipe } from "../../src/recipe/contract.ts";

const BESTELLUNGEN = "https://eu.store.bambulab.com/de/account/orders";
const LISTE = "https://eu-store-api.bambulab.com/mall-order/user/info/my/order/list";
const SEITE = 10;

interface Bestellung {
  orderCode: string;
  createTime: number;
  netPayment: number | null;
  invoice: { invoiceNum: number; url: string; type: number }[] | null;
}

interface Antwort {
  data?: { total: number; records: Bestellung[] };
}

/** Öffnet „Meine Bestellungen“ und fängt die erste Seite samt Anfrage der Seite ab */
async function ersteSeite(page: Page): Promise<{ anfrage: Request; antwort: Antwort }> {
  const geladen = page.waitForResponse((r) => r.url().startsWith(LISTE), { timeout: 30_000 });
  await page.goto(BESTELLUNGEN);
  const response = await geladen;
  return { anfrage: response.request(), antwort: (await response.json()) as Antwort };
}

const tag = (ms: number) => new Date(ms).toISOString().slice(0, 10);

type Kontext = Parameters<Parameters<typeof defineBrowserRecipe>[0]["listInvoices"]>[0];

/** Alle Bestellungen bis vor `since`, neueste zuerst; weitere Seiten mit den Kopfzeilen der Seite */
async function bestellungenLesen({ page, context, step }: Kontext, since: string) {
  const { anfrage, antwort } = await step("Bestellungen öffnen", () => ersteSeite(page));
  const bestellungen = [...(antwort.data?.records ?? [])];
  const gesamt = antwort.data?.total ?? 0;
  const body = JSON.parse(anfrage.postData() ?? "{}") as Record<string, unknown>;
  for (let seite = 2; bestellungen.length < gesamt && seite <= 50; seite++) {
    if (tag(bestellungen.at(-1)!.createTime) < since) break;
    const weitere = await step("Weitere Bestellungen lesen", async () => {
      const r = await context.request.post(LISTE, {
        headers: anfrage.headers(),
        data: { ...body, current: seite, size: SEITE },
      });
      if (!r.ok()) throw new Error(`Bestellungen: HTTP ${r.status()}`);
      return ((await r.json()) as Antwort).data?.records ?? [];
    });
    if (weitere.length === 0) break;
    bestellungen.push(...weitere);
  }
  return bestellungen;
}

function rechnungen(bestellungen: Bestellung[], since: string): InvoiceRef[] {
  const invoices: InvoiceRef[] = [];
  for (const b of bestellungen) {
    const date = tag(b.createTime);
    if (date < since) continue;
    for (const inv of b.invoice ?? []) {
      const gutschrift = inv.type === 3;
      invoices.push({
        id: `${b.orderCode}-${gutschrift ? "gutschrift" : "rechnung"}-${inv.invoiceNum}`,
        date,
        // Der Betrag der Gutschrift steht nur im PDF
        total: !gutschrift && b.netPayment !== null ? Math.round(b.netPayment * 100) : undefined,
        currency: "EUR",
        title: gutschrift ? "Bambu Lab Gutschrift" : "Bambu Lab Rechnung",
        // Signierter Link, 15 Minuten gültig
        data: { url: inv.url },
      });
    }
  }
  return invoices;
}

export default defineBrowserRecipe({
  id: "bambulab-de",
  name: "Bambu Lab (DE)",
  version: "1.0.0",
  loginUrl: "https://eu.store.bambulab.com/de/account",

  async isLoggedIn({ page }) {
    // Angemeldet, wenn die Seite ihre Bestellungen laden darf; sonst leitet der Store zur Anmeldung oder die API lehnt ab
    const antwort = page
      .waitForResponse((r) => r.url().startsWith(LISTE), { timeout: 30_000 })
      .catch(() => null);
    await page.goto(BESTELLUNGEN);
    const r = await antwort;
    if (!r?.ok()) return false;
    const json = (await r.json().catch(() => null)) as Antwort | null;
    return Array.isArray(json?.data?.records);
  },

  async listInvoices(ctx, { since }) {
    const bestellungen = await bestellungenLesen(ctx, since);
    const invoices = rechnungen(bestellungen, since);
    ctx.log(`${bestellungen.length} Bestellungen, ${invoices.length} Rechnungen und Gutschriften`);
    return invoices;
  },

  async download(ctx, invoice) {
    const laden = (url: string) => ctx.step("Rechnung laden", () => ctx.fetchFile(url));
    let file = await laden((invoice.data as { url: string }).url);
    if (file.status === 403) {
      // Link abgelaufen: die Liste frisch lesen
      const frisch = rechnungen(await bestellungenLesen(ctx, invoice.date), invoice.date);
      const url = (frisch.find((r) => r.id === invoice.id)?.data as { url?: string } | undefined)
        ?.url;
      if (!url) throw new Error("Rechnung nicht mehr in der Bestellung");
      file = await laden(url);
    }
    if (file.status !== 200 || !file.contentType.includes("pdf"))
      throw new Error(`Rechnung: HTTP ${file.status}`);
    return { bytes: file.bytes, filename: `bambulab-${invoice.id}.pdf` };
  },
});
