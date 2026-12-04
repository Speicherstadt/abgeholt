/**
 * CHECK24 Kundenbereich: Belege der Verträge, die über CHECK24 laufen.
 * - Kfz-Versicherung (kfz.check24.de): der Versicherungsschein mit der Beitragsrechnung und Dokumente, die nach
 *   Rechnung oder Beitrag klingen; Grüne Karte, Bedingungen und Beratungsprotokoll sind keine Belege.
 * - Energie (kundenbereich.energie.check24.de): PDF-Anhänge eingehender Nachrichten des Anbieters zu Rechnung,
 *   Abschlag oder Gutschrift (`/api/ms/<lead>/pb/mailbox/providers/<anbieter>/messages/`).
 * Die Verträge findet das Rezept über die Links auf der Aktivitäten- und der Versicherungsseite.
 */
import type { Page } from "playwright";
import type { InvoiceRef } from "../../src/recipe/contract.ts";
import { defineBrowserRecipe } from "../../src/recipe/contract.ts";

const AKTIVITAETEN = "https://kundenbereich.check24.de/user/account/activities.html";
const VERSICHERUNGEN = "https://kundenbereich.check24.de/insurance-center.html";

/** Dokumente, die Belege sind: Versicherungsschein (mit Beitragsrechnung), Rechnung, Beitrag, Abschlag, Gutschrift */
export const BELEG = /versicherungsschein|rechnung|beitrag|abschlag|gutschrift/i;

/** „03.11.2026“ → 2026-11-03 */
const iso = (text: string) => {
  const m = text.match(/(\d{2})\.(\d{2})\.(\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};

interface Nachricht {
  id: string;
  headline: string;
  direction: string;
  createdAt: string;
  attachments?: { id: string; title: string; filename: string; mimetype: string; url: string }[];
}

/** Vertragsseiten aus den Übersichten: Kfz-Verträge und Energieverträge */
async function vertraege(page: Page): Promise<string[]> {
  const links = new Set<string>();
  for (const seite of [AKTIVITAETEN, VERSICHERUNGEN]) {
    await page.goto(seite);
    await page.waitForLoadState("networkidle").catch(() => {});
    const hrefs = await page
      .locator("a[href]")
      .evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href));
    for (const h of hrefs) {
      // Weiterleitungen des Kundenbereichs (kb/clickout?url=…) auspacken
      const ziel = h.includes("/kb/clickout?url=")
        ? decodeURIComponent(h.split("url=")[1] ?? "")
        : h;
      if (/kfz\.check24\.de\/kundenbereich\/vertrag\/details\/\?.*vertragsId=/.test(ziel)) {
        const u = new URL(ziel);
        links.add(
          `${u.origin}${u.pathname}?produktTyp=${u.searchParams.get("produktTyp")}&vertragsId=${u.searchParams.get("vertragsId")}`,
        );
      }
      if (/kundenbereich\.energie\.check24\.de\/(gas|strom)\/\d+\/details/.test(ziel))
        links.add(ziel.replace(/[?#].*$/, ""));
    }
  }
  return [...links];
}

async function kfzDokumente(page: Page, vertrag: string): Promise<InvoiceRef[]> {
  await page.goto(vertrag);
  await page
    .locator('a[href*="/vertragsStand/dokumente/"]')
    .first()
    .waitFor({ timeout: 20_000 })
    .catch(() => {});
  const docs = await page.locator('a[href*="/vertragsStand/dokumente/"]').evaluateAll((as) =>
    as.map((a) => {
      let umfeld: Element | null = a;
      for (let i = 0; i < 4 && umfeld; i++) umfeld = umfeld.parentElement;
      return {
        url: (a as HTMLAnchorElement).href,
        name: (a.textContent ?? "").trim().replace(/\s+/g, " "),
        // biome-ignore lint/performance/useDomNodeTextContent: Name, Größe und Datum stehen erst gerendert getrennt
        umfeld: (umfeld as HTMLElement | null)?.innerText ?? "",
      };
    }),
  );
  const vertragsId = new URL(vertrag).searchParams.get("vertragsId") ?? "";
  return docs
    .filter((d) => BELEG.test(d.name))
    .map((d) => ({
      id: `kfz-${vertragsId.slice(0, 8)}-${d.url.split("/dokumente/")[1]?.slice(0, 36)}`,
      date: iso(d.umfeld) ?? new Date().toISOString().slice(0, 10),
      title: `CHECK24 Kfz: ${d.name}`,
      data: { url: d.url },
    }));
}

async function energieDokumente(page: Page, vertrag: string): Promise<InvoiceRef[]> {
  const geladen = page
    .waitForResponse((r) => /\/pb\/mailbox\/providers\/\d+\/messages/.test(r.url()), {
      timeout: 30_000,
    })
    .catch(() => null);
  await page.goto(vertrag);
  const antwort = await geladen;
  const nachrichten = ((await antwort?.json().catch(() => null)) ?? []) as Nachricht[];
  const refs: InvoiceRef[] = [];
  for (const n of nachrichten) {
    if (n.direction !== "incoming" || !BELEG.test(n.headline)) continue;
    for (const a of n.attachments ?? []) {
      if (a.mimetype !== "application/pdf") continue;
      refs.push({
        id: `energie-${n.id}-${a.id}`,
        date: n.createdAt.slice(0, 10),
        title: `CHECK24 Energie: ${n.headline.replace(/^.*? - /, "")}`,
        data: { url: new URL(a.url, "https://kundenbereich.energie.check24.de").href },
      });
    }
  }
  return refs;
}

export default defineBrowserRecipe({
  id: "check24-de",
  name: "CHECK24 (DE)",
  version: "1.0.0",
  loginUrl: "https://kundenbereich.check24.de/user/account.html",

  async isLoggedIn({ page }) {
    const geprueft = page
      .waitForResponse((r) => r.url().includes("/kb/api/user/validate"), { timeout: 30_000 })
      .catch(() => null);
    await page.goto(AKTIVITAETEN);
    // Ohne Sitzung leitet CHECK24 zur Anmeldung auf accounts.check24.de
    if (!new URL(page.url()).host.startsWith("kundenbereich.")) return false;
    const r = await geprueft;
    return r?.ok() ?? false;
  },

  async listInvoices({ page, step, log }, { since }) {
    const alle = await step("Verträge suchen", () => vertraege(page));
    const invoices: InvoiceRef[] = [];
    for (const vertrag of alle) {
      const refs = await step(
        vertrag.includes("kfz.") ? "Kfz-Vertrag lesen" : "Energievertrag lesen",
        () =>
          vertrag.includes("kfz.") ? kfzDokumente(page, vertrag) : energieDokumente(page, vertrag),
      );
      invoices.push(...refs.filter((r) => r.date >= since));
    }
    log(`${alle.length} Verträge, ${invoices.length} Belege`);
    return invoices;
  },

  async download({ step, fetchFile }, invoice) {
    const { url } = invoice.data as { url: string };
    const file = await step("Dokument laden", () => fetchFile(url));
    if (file.status !== 200 || !file.contentType.includes("pdf"))
      throw new Error(`Dokument: HTTP ${file.status}`);
    return { bytes: file.bytes, filename: `check24-${invoice.id}.pdf` };
  },
});
