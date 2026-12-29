import type { Page } from "playwright";
import {
  defineBrowserRecipe,
  type InvoiceRef,
  LoginRequiredError,
} from "../../../src/recipe/contract.ts";

const HOST = "nutzerportal.brunata-muenchen.de";
const BASE = `https://${HOST}`;
const LOGIN = `${BASE}/np_anmeldung/index.html?sap-language=DE`;
const ACCOUNT = `${BASE}/np_dienste/index.html?sap-language=DE`;
const SERVICE = `${BASE}/sap/opu/odata/bme/NP_DOCUMENTS_SRV/`;
const DOC_KEYS = [
  "Document",
  "DocType",
  "DocPart",
  "DocVers",
  "ArObjectRcm",
  "ArcDocId",
  "DocName",
  "DownlName",
  "Docart",
  "KpSource",
  "EaErstelldat",
  "Eatyp",
];
const UVI_KEYS = ["PropertyId", "UserUnitID", "BusinessPartnerID", "VaNr"];

type Row = Record<string, unknown>;

function row(value: unknown): Row {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Ungültiger Dokumenteintrag.");
  }
  return value as Row;
}

function readString(value: unknown, field: string): string {
  if (typeof value !== "string") throw new Error(`Dokumentfeld fehlt: ${field}`);
  return value;
}

function dateTime(value: unknown): string {
  const raw = readString(value, "Datum");
  const sap = /^\/Date\((-?\d+)(?:[+-]\d{4})?\)\/$/.exec(raw);
  const date = sap ? new Date(Number(sap[1])) : new Date(raw);
  if (!Number.isFinite(date.getTime())) throw new Error("Ungültiges Dokumentdatum.");
  return date.toISOString().slice(0, 19);
}

function odataString(value: string): string {
  return `'${encodeURIComponent(value.replace(/'/g, "''")).replace(/'/g, "%27")}'`;
}

function streamUrl(entity: string, keys: string[], entry: Row): string {
  const key = keys
    .map((field) => {
      const value = entry[field];
      return field === "EaErstelldat"
        ? `${field}=datetime'${dateTime(value)}'`
        : `${field}=${odataString(readString(value, field))}`;
    })
    .join(",");
  return `${SERVICE + entity}(${key})/$value`;
}

async function stableId(prefix: string, value: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return `${prefix}-${[...new Uint8Array(hash)].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
}

function hasPortalPage(page: Page): boolean {
  const url = new URL(page.url());
  return url.host === HOST && url.pathname === "/np_dienste/index.html";
}

async function loggedIn(page: Page): Promise<boolean> {
  if (!hasPortalPage(page)) {
    const url = new URL(page.url());
    if (url.host === HOST && url.pathname.startsWith("/np_anmeldung/")) return false;
    await page.goto(ACCOUNT, { waitUntil: "domcontentloaded" });
  }
  try {
    await page
      .getByRole("link", { name: "Abmelden", exact: true })
      .first()
      .waitFor({ state: "attached", timeout: 20000 });
    return hasPortalPage(page);
  } catch {
    return false;
  }
}

function parseGermanDate(value: string): string {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value.trim());
  if (!match) throw new Error("Unbekanntes Format des Verbrauchsdatums.");
  const iso = [match[3], match[2], match[1]].join("-");
  if (dateTime(iso).slice(0, 10) !== iso) throw new Error("Ungültiges Verbrauchsdatum.");
  return iso;
}

async function currentReadingDate(page: Page): Promise<string | null> {
  const dateHeading = page.getByRole("heading", { name: /^\d{2}\.\d{2}\.\d{4}$/ }).first();
  if (!new URL(page.url()).hash.startsWith("#/Startseite")) {
    const url = new URL(page.url());
    url.hash = "#/Startseite~/";
    await page.goto(url.href);
  }
  try {
    await dateHeading.waitFor({ state: "visible", timeout: 20000 });
    const text = await dateHeading.textContent();
    return text ? parseGermanDate(text) : null;
  } catch {
    return null;
  }
}

async function readDocumentRows(page: Page): Promise<Row[]> {
  const heading = page.getByRole("heading", { name: "Meine Dokumente", exact: true });
  if (!new URL(page.url()).hash.startsWith("#/Docu~")) {
    const url = new URL(page.url());
    url.hash = "#/Docu~/Documents";
    await page.goto(url.href);
  }
  await heading.waitFor({ state: "visible", timeout: 30000 });
  const result = await heading.evaluate(async (element) => {
    type Model = { getProperty(path: string): unknown };
    type Control = {
      getParent?: () => Control | null;
      getViewName?: () => string;
      getModel?: (name: string) => Model | undefined;
      getController?: () => { getAppProperty?: (path: string) => unknown };
    };
    const sap = (
      window as unknown as {
        sap?: { ui?: { getCore?: () => { byId: (id: string) => Control | undefined } } };
      }
    ).sap;
    const core = sap?.ui?.getCore?.();
    if (!core) throw new Error("Dokumentenoberfläche nicht verfügbar.");
    const nearest = (node: Element | null): Control | undefined =>
      node ? (node.id && core.byId(node.id)) || nearest(node.parentElement) : undefined;
    const documentsView = (control: Control | null | undefined): Control | null | undefined =>
      !control || control.getViewName?.() === "bme.np.documents.view.Documents"
        ? control
        : documentsView(control.getParent?.());
    // 120 Versuche mit je 250 ms: 30 Sekunden
    for (const _ of Array.from({ length: 120 })) {
      const control = documentsView(nearest(element));
      const model = control?.getModel?.("Documents");
      const app = control?.getModel?.("appProperties");
      const busy =
        control?.getController?.()?.getAppProperty?.("/isLoadDocumentsBusy") ??
        app?.getProperty("/isLoadDocumentsBusy");
      const groups = model?.getProperty("/groups");
      if (busy === false && Array.isArray(groups)) {
        const documents: unknown[] = [];
        for (const group of groups) {
          if (!Array.isArray(group?.documents)) throw new Error("Dokumentengruppe fehlt.");
          documents.push(...group.documents);
        }
        // SAP liefert Datumswerte als Date-Objekte; explizit in ISO-Strings umwandeln.
        return JSON.parse(JSON.stringify(documents)) as unknown[];
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error("Die Dokumentenansicht wurde nicht vollständig geladen.");
  });
  return result.map(row);
}

function generalKind(doc: Row): string {
  const label = [doc.DocName, doc.GroupDescr, doc.Docart].join(" ");
  if (/verbrauchs(?:information|daten)|\buvi\b/i.test(label)) return "consumption-information";
  if (/abrechnung|rechnung|gutschrift/i.test(label)) return "invoice";
  return "document";
}

async function documentRefs(
  entries: Row[],
  latestReading: string | null,
  since: string,
): Promise<InvoiceRef[]> {
  const documents: InvoiceRef[] = [];
  for (const doc of entries) {
    if (doc.uvi === true) {
      const from = dateTime(doc.VaFrom).slice(0, 10);
      const to = dateTime(doc.VaTo).slice(0, 10);
      if (!latestReading) {
        throw new Error("Aktueller Verbrauchsstand fehlt; Datum des UVI-Dokuments ist unklar.");
      }
      // Vor dem ersten Stand des Zeitraums nicht das Ende nehmen: Das läge in der Zukunft, und die fertige
      // Fassung bekäme dieselbe ID und würde nie geladen.
      const date = latestReading < from ? from : latestReading < to ? latestReading : to;
      if (date < since) continue;
      const url = streamUrl("UviPdfDocStreamSet", UVI_KEYS, doc);
      const id = await stableId("uvi", `${url}|${date}`);
      documents.push({
        id,
        date,
        documentKind: "consumption-information",
        title: `Unterjährige Verbrauchsinformation (Stand ${date})`,
        data: { url, filename: `BRUdirekt-Verbrauchsinformation-${date}.pdf` },
      });
    } else {
      const date = dateTime(doc.EaErstelldat).slice(0, 10);
      if (date < since) continue;
      const url = streamUrl("DocStreamSet", DOC_KEYS, doc);
      const title = readString(doc.DocName, "DocName").trim();
      if (!title) throw new Error("Dokumenttitel fehlt.");
      const id = await stableId("doc", url);
      documents.push({
        id,
        date,
        title,
        documentKind: generalKind(doc),
        data: { url, filename: readString(doc.DownlName, "DownlName") },
      });
    }
  }
  return documents;
}

export default defineBrowserRecipe({
  id: "brudirekt-de",
  name: "BRUdirekt",
  version: "1.0.3",
  hosts: [HOST],
  loginUrl: LOGIN,
  documentKinds: [
    {
      id: "consumption-information",
      label: { de: "Verbrauchsinformation", en: "Consumption report" },
    },
    { id: "document", label: { de: "Sonstiges Dokument", en: "Other document" } },
  ],
  async isLoggedIn({ page }) {
    return loggedIn(page);
  },
  async listInvoices(ctx, { since }) {
    if (!(await ctx.step("Anmeldesitzung prüfen", () => loggedIn(ctx.page)))) {
      throw new LoginRequiredError("Bitte bei BRUdirekt anmelden.");
    }
    const latestReading = await ctx.step("Aktuellen Verbrauchsstand lesen", () =>
      currentReadingDate(ctx.page),
    );
    const rows = await ctx.step("Dokumentenansicht öffnen und lesen", () =>
      readDocumentRows(ctx.page),
    );
    const entries = await ctx.step("Dokumente und Versionen zuordnen", () =>
      documentRefs(rows, latestReading, since),
    );
    const documents = new Map(entries.map((doc) => [doc.id, doc]));
    ctx.log(`${documents.size} Dokumente im gewählten Zeitraum erfasst.`);
    return [...documents.values()].sort((a, b) => b.date.localeCompare(a.date));
  },
  async download(ctx, invoice) {
    return ctx.step("PDF herunterladen und prüfen", async () => {
      const data = invoice.data as { url: string; filename: string };
      const file = await ctx.fetchFile(data.url);
      if ([401, 403].includes(file.status)) {
        throw new LoginRequiredError("Die BRUdirekt-Sitzung ist abgelaufen.");
      }
      if (file.status !== 200 || new TextDecoder().decode(file.bytes.slice(0, 5)) !== "%PDF-") {
        throw new Error(`PDF-Download fehlgeschlagen (HTTP ${file.status}).`);
      }
      const filename = Array.from(data.filename, (char) =>
        char.charCodeAt(0) < 32 || char === "/" || char === "\\" ? "_" : char,
      )
        .join("")
        .trim();
      return {
        bytes: file.bytes,
        filename: /\.pdf$/i.test(filename) ? filename : `${filename}.pdf`,
      };
    });
  },
});
