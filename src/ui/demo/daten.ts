/**
 * Ausgedachte Daten der Demo (speicherstadt.org/abgeholt/demo/): dieselben Konten und Nummern wie die Screenshots
 * (scripts/screenshots.ts), nie echte Rechnungen. Zeiten relativ zu jetzt, damit die Demo immer frisch aussieht.
 */

import amazon from "../../../recipes/amazon-de/README.md?raw";
import cloudflare from "../../../recipes/cloudflare/README.md?raw";
import ebay from "../../../recipes/ebay-de/README.md?raw";
import github from "../../../recipes/github/README.md?raw";
import smartmobil from "../../../recipes/smartmobil/README.md?raw";
import type { Account, Delivery, Invoice, Recipe, Run, Webhook } from "../api.ts";

export const vor = (tage: number) => new Date(Date.now() - tage * 86_400_000).toISOString();
const tag = (tage: number) => vor(tage).slice(0, 10);

export const recipes: Recipe[] = [
  rezept("amazon-de", "Amazon.de", "browser", "1.0.0", amazon),
  {
    ...rezept("cloudflare", "Cloudflare", "api", "1.0.0", cloudflare),
    secrets: [{ name: "token", label: "API-Token (Berechtigung Account › Billing › Read)" }],
  },
  rezept("ebay-de", "eBay.de", "browser", "1.0.0", ebay),
  { ...rezept("github", "GitHub", "browser", "1.1.0", github), autoLogin: true },
  rezept("smartmobil", "smartmobil.de", "browser", "1.0.0", smartmobil),
];

function rezept(
  id: string,
  name: string,
  kind: "api" | "browser",
  version: string,
  readme: string,
): Recipe {
  return { id, name, kind, version, readme, secrets: [], autoLogin: false };
}

type Beispiel = {
  recipe: string;
  name: string;
  rechnungen: [string, number, number, string, string][];
};

const beispiel: Beispiel[] = [
  {
    recipe: "amazon-de",
    name: "Amazon privat",
    rechnungen: [
      ["302-0000000-0000001", 3, 3499, "EUR", "Amazon Rechnung"],
      ["302-0000000-0000002", 9, 1299, "EUR", "Amazon Rechnung"],
      ["302-0000000-0000003", 16, 5990, "EUR", "Amazon Gutschrift"],
    ],
  },
  {
    recipe: "cloudflare",
    name: "Cloudflare",
    rechnungen: [
      ["IN-10000001", 5, 820, "USD", "Cloudflare Rechnung"],
      ["IN-10000002", 35, 820, "USD", "Cloudflare Rechnung"],
    ],
  },
  {
    recipe: "github",
    name: "GitHub",
    rechnungen: [["ch_beispiel0001", 12, 1000, "USD", "GitHub Zahlung"]],
  },
  {
    recipe: "ebay-de",
    name: "eBay",
    rechnungen: [["01-00000-00001", 20, 7599, "EUR", "eBay Ladekabel Typ 2"]],
  },
  {
    recipe: "smartmobil",
    name: "Handyvertrag",
    rechnungen: [
      ["B000000001", 1, 1499, "EUR", "smartmobil Rechnung 11/2026"],
      ["B000000002", 31, 1499, "EUR", "smartmobil Rechnung 10/2026"],
    ],
  },
];

export type Zustand = {
  accounts: (Omit<Account, "lastRun"> & { lastRunId: string | null })[];
  runs: Run[];
  invoices: Omit<Invoice, "deliveries">[];
  webhooks: Omit<Webhook, "deliveries">[];
  deliveries: Omit<Delivery, "recipeId" | "externalInvoiceId" | "date" | "accountName">[];
  mail: { host: string; port: number; user: string; folder: string; hasPassword: boolean } | null;
};

/** Der Anfangszustand; jedes Neuladen der Seite beginnt wieder hier */
export function anfang(): Zustand {
  const z: Zustand = {
    accounts: [],
    runs: [],
    invoices: [],
    webhooks: [],
    deliveries: [],
    mail: null,
  };
  z.webhooks.push({
    id: "haben",
    name: "Haben",
    url: "https://haben.example/api/v1/belege",
    headerNames: ["Authorization"],
    fileField: "datei",
    params: { externalSource: "abgeholt", externalId: "{{recipe}}:{{invoice_id}}" },
    enabled: true,
    createdAt: vor(40),
  });
  for (const [i, konto] of beispiel.entries()) {
    const accountId = `konto-${konto.recipe}`;
    const runId = `lauf-${konto.recipe}`;
    const status = konto.recipe === "smartmobil" ? "login_required" : "ok";
    z.runs.push({
      id: runId,
      accountId,
      recipeId: konto.recipe,
      recipeVersion: recipes.find((r) => r.id === konto.recipe)?.version ?? "1.0.0",
      status,
      since: tag(365),
      found: konto.rechnungen.length + 4,
      downloaded: status === "ok" ? konto.rechnungen.length : 0,
      skipped: status === "ok" ? 4 : 0,
      errors: [],
      log: [
        "Sitzung geladen",
        "Rechnungen gelesen",
        status === "ok" ? "fertig" : "Anmeldung nötig",
      ],
      startedAt: vor(0.02 * (i + 1)),
      finishedAt: vor(0.02 * (i + 1)),
      prompt: null,
    });
    z.accounts.push({
      id: accountId,
      recipeId: konto.recipe,
      name: konto.name,
      secretNames: konto.recipe === "cloudflare" ? ["token"] : [],
      // Die Sitzung des Handyvertrags ist älter als der Abruf: nächster Schritt „Anmelden“
      sessionSavedAt:
        konto.recipe === "cloudflare" ? null : vor(konto.recipe === "smartmobil" ? 40 : 2),
      login: null,
      createdAt: vor(60),
      lastRunId: runId,
    });
    for (const [nummer, alter, betrag, waehrung, titel] of konto.rechnungen) {
      const id = `rechnung-${nummer}`;
      z.invoices.push({
        id,
        recipeId: konto.recipe,
        accountId,
        runId,
        invoiceId: nummer,
        date: tag(alter),
        total: betrag,
        currency: waehrung,
        title: titel,
        kind: "pdf",
        sha256: "",
        size: 0,
        originalFilename: null,
        fetchedAt: vor(alter > 10 ? alter - 1 : 0.1),
      });
      z.deliveries.push({
        id: `zustellung-${nummer}`,
        webhookId: "haben",
        invoiceId: id,
        status: alter < 2 ? "pending" : "sent",
        attempts: 1,
        nextAttemptAt: vor(-0.01),
        responseStatus: alter < 2 ? null : 201,
        lastError: alter < 2 ? "Haben nicht erreichbar (Zeitüberschreitung)" : null,
        createdAt: vor(alter),
        deliveredAt: alter < 2 ? null : vor(alter - 0.5),
      });
    }
  }
  return z;
}
