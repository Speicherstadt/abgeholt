/**
 * Google: Rechnungen aus dem Google-Zahlungscenter (pay.google.com › Aktivitäten), etwa für Google One mit Gemini
 * (Google AI Pro, Ultra), Google Play und den Google Store. Die Liste steckt in einem Frame von
 * payments.google.com; eine Transaktion mit Rechnung zeigt im Detail „Rechnung mit ausgewiesener Umsatzsteuer
 * herunterladen“. Kennung ist die Transaktions-ID aus dem Detail (etwa GPA.… oder SOP.…).
 */
import type { Frame, Page } from "playwright";
import { defineBrowserRecipe } from "../../src/recipe/contract.ts";

const AKTIVITAET = "https://pay.google.com/gp/w/home/activity?hl=de";
const RECHNUNG = /Rechnung mit ausgewiesener\s+Umsatzsteuer herunterladen/;

interface Zeile {
  /** Händler, etwa „Google One“ oder „Google Play Apps“ */
  haendler: string;
  /** „12. Nov. · Google AI Pro (2 TB) (Google One)“ */
  text: string;
  /** „−21,99 €“ */
  betrag: string;
  erstattet: boolean;
}

interface GoogleData {
  text: string;
  betrag: string;
}

const MONATE = [
  "jan",
  "feb",
  "märz",
  "apr",
  "mai",
  "juni",
  "juli",
  "aug",
  "sept",
  "okt",
  "nov",
  "dez",
];

/** „12. Nov.“ oder „3. Dez. 2024“ als JJJJ-MM-TT; ohne Jahr das laufende, außer das Datum läge in der Zukunft */
export function datumAus(text: string, heute = new Date()): string | null {
  const m = text.match(/^(\d{1,2})\.\s*([A-Za-zä]+)\.?\s*(\d{4})?/);
  const monat = m
    ? MONATE.findIndex((name) => m[2]!.toLowerCase().startsWith(name.slice(0, 3)))
    : -1;
  if (!m || monat < 0) return null;
  let jahr = m[3] ? Number(m[3]) : heute.getFullYear();
  const datum = () => `${jahr}-${String(monat + 1).padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  if (!m[3] && datum() > heute.toISOString().slice(0, 10)) jahr--;
  return datum();
}

/** „−21,99 €“ als Cent (positiv für eine Zahlung) und Währung */
export function betragAus(text: string): { total: number; currency: string } | null {
  const m = text.replace(/\s/g, "").match(/([−-]?)([\d.]+),(\d{2})(€|\$|£)/);
  if (!m) return null;
  const cents = Number(m[2]!.replace(/\./g, "")) * 100 + Number(m[3]);
  const currency = { "€": "EUR", $: "USD", "£": "GBP" }[m[4] as "€"];
  return { total: m[1] ? cents : -cents, currency };
}

/** Der Frame mit der Liste der Aktivitäten */
async function liste(page: Page): Promise<Frame> {
  await page.goto(AKTIVITAET);
  for (let i = 0; i < 40; i++) {
    const frame = page.frames().find((f) => f.url().includes("/timelineview"));
    if (frame && (await frame.locator("[role=row]").count()) > 0) return frame;
    await page.waitForTimeout(500);
  }
  throw new Error("Liste der Aktivitäten nicht gefunden");
}

async function zeilen(frame: Frame): Promise<Zeile[]> {
  return frame.locator("[role=row]").evaluateAll((rows) =>
    rows.map((row) => {
      const info = [...row.querySelectorAll("[data-info-message]")].map((e) => {
        try {
          return String(
            (JSON.parse(e.getAttribute("data-info-message") ?? "[]") as unknown[])[0] ?? "",
          );
        } catch {
          return "";
        }
      });
      return {
        haendler: info[0] ?? "",
        text: info[1] ?? "",
        betrag: info[2] ?? "",
        erstattet: info.slice(3).some((t) => /erstattet/i.test(t)),
      };
    }),
  );
}

/** „Weitere Transaktionen anzeigen“, bis die älteste Zeile vor `since` liegt oder nichts mehr kommt */
async function nachladen(frame: Frame, since: string) {
  for (let runde = 0; runde < 30; runde++) {
    const alle = await zeilen(frame);
    const aelteste = alle
      .map((z) => datumAus(z.text))
      .filter(Boolean)
      .pop();
    const mehr = frame.getByText("Weitere Transaktionen anzeigen");
    if ((aelteste && aelteste < since) || !(await mehr.isVisible().catch(() => false))) return;
    await mehr.click();
    for (let i = 0; i < 20 && (await zeilen(frame)).length <= alle.length; i++)
      await frame.page().waitForTimeout(500);
  }
}

/** Öffnet das Detail der Zeile `index` und liest die Transaktions-ID */
async function detail(frame: Frame, index: number): Promise<string | null> {
  const lesen = async () =>
    // biome-ignore lint/performance/useDomNodeTextContent: die Bezeichnung und die ID stehen erst im gerenderten Text getrennt
    (await frame.locator("body").innerText()).match(/TRANSAKTIONS-ID\s+(\S+)/i)?.[1] ?? null;
  // Das Detail der vorigen Transaktion bleibt stehen, bis das neue geladen ist: auf eine andere ID warten
  const vorher = await lesen();
  await frame.locator("[role=row]").nth(index).click();
  for (let i = 0; i < 30; i++) {
    await frame.page().waitForTimeout(500);
    const id = await lesen();
    if (id && id !== vorher) {
      // Kurz warten, bis auch der Knopf für die Rechnung im neuen Detail steht
      await frame.page().waitForTimeout(500);
      return id;
    }
  }
  return null;
}

export default defineBrowserRecipe({
  id: "google-de",
  name: "Google (DE)",
  version: "1.0.0",
  loginUrl:
    "https://accounts.google.com/ServiceLogin?continue=https%3A%2F%2Fpay.google.com%2Fgp%2Fw%2Fhome%2Factivity",

  async isLoggedIn({ page }) {
    await page.goto(AKTIVITAET);
    await page.waitForLoadState("load");
    // Ohne Sitzung leitet Google auf accounts.google.com um
    return new URL(page.url()).host === "pay.google.com";
  },

  async listInvoices({ page, step, log }, { since }) {
    const frame = await step("Aktivitäten öffnen", () => liste(page));
    await step("Ältere Transaktionen nachladen", () => nachladen(frame, since));
    const alle = await step("Transaktionen lesen", () => zeilen(frame));
    const invoices = [];
    let ohneRechnung = 0;
    for (const [index, zeile] of alle.entries()) {
      const date = datumAus(zeile.text);
      const betrag = betragAus(zeile.betrag);
      if (!date || date < since || !betrag) continue;
      const id = await step("Transaktion öffnen", () => detail(frame, index));
      const hatRechnung = await frame
        .getByText(RECHNUNG)
        .last()
        .isVisible()
        .catch(() => false);
      if (!id || !hatRechnung) {
        ohneRechnung++;
        continue;
      }
      const titel = zeile.text.split(" · ").slice(1).join(" · ") || zeile.haendler;
      invoices.push({
        id,
        date,
        ...betrag,
        title: `${titel}${zeile.erstattet ? " (erstattet)" : ""}`,
        data: { text: zeile.text, betrag: zeile.betrag } satisfies GoogleData,
      });
    }
    // Ohne Rechnung: etwa Käufe bei Drittanbietern oder Gutschriften ohne eigenen Beleg
    log(`${invoices.length} Rechnungen, ${ohneRechnung} Transaktionen ohne Rechnung`);
    return invoices;
  },

  async download({ page, step, download }, invoice) {
    const data = invoice.data as GoogleData;
    const frame = await step("Aktivitäten öffnen", () => liste(page));
    await step("Transaktion suchen", () => nachladen(frame, invoice.date));
    const alle = await zeilen(frame);
    const index = alle.findIndex((z) => z.text === data.text && z.betrag === data.betrag);
    if (index < 0) throw new Error("Transaktion nicht mehr in der Liste");
    const id = await step("Transaktion öffnen", () => detail(frame, index));
    if (id !== invoice.id) throw new Error("Transaktion passt nicht zur Rechnung");
    const file = await step("Rechnung herunterladen", () =>
      download(() => frame.getByText(RECHNUNG).last().click()),
    );
    return { bytes: file.bytes, filename: `google-${invoice.id}.pdf` };
  },
});
