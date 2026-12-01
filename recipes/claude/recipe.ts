/**
 * Claude (claude.ai): Rechnungen des Abos (Pro, Max) aus Einstellungen › Abrechnung. Die Seite lädt sie über die
 * interne API `/api/stripe/<Organisation>/invoices`; das PDF liegt bei Stripe (`invoice_pdf_url`). Alle
 * Organisationen des Kontos, in denen die Abrechnung sichtbar ist (die anderen antworten mit 403).
 */
import type { Page } from "playwright";
import { defineBrowserRecipe } from "../../src/recipe/contract.ts";

const BILLING = "https://claude.ai/settings/billing";

interface ClaudeInvoice {
  invoice_number: string;
  status: string;
  total: number;
  currency: string;
  created_ts: number;
  invoice_pdf_url: string;
}

/**
 * Öffnet die Abrechnung und wartet, bis die Seite wirklich da ist. Davor schiebt Cloudflare
 * manchmal „Just a moment…“ oder /api/challenge_redirect; die Prüfung läuft im Browser von selbst durch.
 */
async function abrechnung(page: Page) {
  await page.goto(BILLING);
  for (let i = 0; i < 60; i++) {
    const pfad = new URL(page.url()).pathname;
    const titel = await page.title().catch(() => "");
    if (titel && !/just a moment|einen moment/i.test(titel) && !pfad.startsWith("/api/")) return;
    await page.waitForTimeout(1000);
  }
  throw new Error("claude.ai lädt nicht (Prüfung von Cloudflare hängt): bitte erneut anmelden");
}

/** JSON von claude.ai aus der Seite heraus; die Seite leitet anfangs noch um (/settings → /new#settings) */
async function holen<T>(page: Page, pfad: string): Promise<{ status: number; json: T | null }> {
  for (let versuch = 1; ; versuch++) {
    try {
      return await page.evaluate(async (url) => {
        const response = await fetch(url);
        return { status: response.status, json: response.ok ? await response.json() : null };
      }, pfad);
    } catch (error) {
      if (versuch >= 5 || !/context was destroyed|navigation/i.test(String(error))) throw error;
      await page.waitForLoadState("load");
      await page.waitForTimeout(1500);
    }
  }
}

/** Sekunden oder Millisekunden seit 1970 als JJJJ-MM-TT */
const tag = (ts: number) => new Date(ts < 1e12 ? ts * 1000 : ts).toISOString().slice(0, 10);

export default defineBrowserRecipe({
  id: "claude",
  name: "Claude",
  version: "1.0.0",
  loginUrl: "https://claude.ai/login",

  async isLoggedIn({ page }) {
    await page.goto(BILLING);
    await page.waitForLoadState("load");
    // Ohne Sitzung leitet claude.ai auf /login um (angemeldet bleibt es auf /settings oder /new#settings)
    return !/^\/(login|logout)/.test(new URL(page.url()).pathname);
  },

  async listInvoices({ page, step, log }, { since }) {
    await step("Abrechnung öffnen", () => abrechnung(page));
    const orgs = await step("Organisationen lesen", async () => {
      const antwort = await holen<{ uuid: string }[]>(page, "/api/organizations");
      if (!antwort.json) throw new Error(`Organisationen: HTTP ${antwort.status}`);
      return antwort.json.map((o) => o.uuid);
    });
    const invoices = [];
    for (const org of orgs) {
      let token = "";
      for (let seite = 1; seite <= 50; seite++) {
        const antwort = await step("Rechnungen lesen", () =>
          holen<{ invoices: ClaudeInvoice[]; has_more: boolean; next_page: string | null }>(
            page,
            `/api/stripe/${org}/invoices?limit=24&page=${encodeURIComponent(token)}`,
          ),
        );
        // 403: in dieser Organisation (etwa einem Team) darf das Konto die Abrechnung nicht sehen
        if (antwort.status === 403) break;
        if (!antwort.json) throw new Error(`Rechnungen: HTTP ${antwort.status}`);
        const { invoices: liste, has_more, next_page } = antwort.json;
        for (const i of liste) {
          // Entwürfe und stornierte Rechnungen haben kein gültiges PDF
          if (i.status === "draft" || i.status === "void") continue;
          invoices.push({
            id: i.invoice_number,
            date: tag(i.created_ts),
            total: i.total,
            currency: i.currency.toUpperCase(),
            title: "Claude Abo",
            data: { pdf: i.invoice_pdf_url },
          });
        }
        if (!has_more || !next_page || liste.every((i) => tag(i.created_ts) < since)) break;
        token = next_page;
      }
    }
    log(`${invoices.length} Rechnungen in ${orgs.length} Organisationen`);
    return invoices;
  },

  async download({ step, fetchFile }, invoice) {
    const { pdf } = invoice.data as { pdf: string };
    const file = await step("Rechnung von Stripe laden", () => fetchFile(pdf));
    if (
      file.status !== 200 ||
      !new TextDecoder().decode(file.bytes.subarray(0, 5)).startsWith("%PDF")
    ) {
      throw new Error(`Rechnung: HTTP ${file.status}, kein PDF`);
    }
    return { bytes: file.bytes, filename: `claude-${invoice.id}.pdf` };
  },
});
