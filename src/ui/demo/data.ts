/**
 * Ausgedachte Daten der Demo (speicherstadt.org/abgeholt/demo/): dieselben Konten und Nummern wie die Screenshots
 * (scripts/screenshots.ts), nie echte Rechnungen. Zeiten relativ zu jetzt, damit die Demo immer frisch aussieht.
 */

import { countryOfRecipe, recipeIdFromPath } from "../../recipe/recipe-path.ts";
import type {
  Account,
  Delivery,
  EmailTarget,
  Invoice,
  Recipe,
  Run,
  WebhookTarget,
} from "../api.ts";

export const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const isoDaysAgo = (days: number) => daysAgo(days).slice(0, 10);

// Alle Rezepte des Repos, Angaben aus dem Quelltext gelesen: der Katalog der Demo zeigt, was es wirklich gibt
const sources = import.meta.glob<string>("../../../recipes/*/*/recipe.ts", {
  query: "?raw",
  import: "default",
  eager: true,
});
const readmes = import.meta.glob<string>("../../../recipes/*/*/README.md", {
  query: "?raw",
  import: "default",
  eager: true,
});

export const recipes: Recipe[] = Object.entries(sources).map(([path, source]) => {
  const id = recipeIdFromPath(path.split("/").slice(-3, -1).join("/"));
  const field = (name: string) => source.match(new RegExp(`${name}: "([^"]+)"`))?.[1];
  const kind = source.includes("defineApiRecipe") ? "api" : "browser";
  const secrets = [...source.matchAll(/\{ name: "([^"]+)", label: "([^"]+)" \}/g)].map((t) => ({
    name: t[1]!,
    label: t[2]!,
  }));
  return {
    id,
    name: field("name") ?? id,
    kind,
    version: field("version") ?? "1.0.0",
    readme: readmes[path.replace("recipe.ts", "README.md")] ?? null,
    secrets,
    autoLogin: kind === "browser" && /\basync login\(/.test(source),
    origin: "builtin" as const,
    hosts: [],
    country: countryOfRecipe(id),
  };
});

type Sample = {
  recipe: string;
  name: string;
  invoices: [string, number, number, string, string][];
};

const SAMPLES: Sample[] = [
  {
    recipe: "amazon-de",
    name: "Amazon privat",
    invoices: [
      ["302-0000000-0000001", 3, 3499, "EUR", "Amazon Rechnung"],
      ["302-0000000-0000002", 9, 1299, "EUR", "Amazon Rechnung"],
      ["302-0000000-0000003", 16, 5990, "EUR", "Amazon Gutschrift"],
    ],
  },
  {
    recipe: "cloudflare",
    name: "Cloudflare",
    invoices: [
      ["IN-10000001", 5, 820, "USD", "Cloudflare Rechnung"],
      ["IN-10000002", 35, 820, "USD", "Cloudflare Rechnung"],
    ],
  },
  {
    recipe: "github",
    name: "GitHub",
    invoices: [["ch_beispiel0001", 12, 1000, "USD", "GitHub Zahlung"]],
  },
  {
    recipe: "ebay-de",
    name: "eBay",
    invoices: [["01-00000-00001", 20, 7599, "EUR", "eBay Ladekabel Typ 2"]],
  },
  {
    recipe: "smartmobil-de",
    name: "Handyvertrag",
    invoices: [
      ["B000000001", 1, 1499, "EUR", "smartmobil Rechnung 11/2026"],
      ["B000000002", 31, 1499, "EUR", "smartmobil Rechnung 10/2026"],
    ],
  },
];

export type DemoState = {
  accounts: (Omit<Account, "lastRun"> & { lastRunId: string | null })[];
  runs: Run[];
  invoices: Omit<Invoice, "deliveries">[];
  webhooks: (Omit<WebhookTarget, "deliveries"> | Omit<EmailTarget, "deliveries">)[];
  deliveries: Omit<Delivery, "recipeId" | "externalInvoiceId" | "date" | "accountName">[];
};

/** Der Anfangszustand; jedes Neuladen der Seite beginnt wieder hier */
/** Belegt als Archiv und Haben als Buchhaltung, wie nach „Belegt anbinden“ und „Haben anbinden“ */
const sampleWebhooks = (): DemoState["webhooks"] => [
  {
    id: "belegt",
    name: "Belegt",
    kind: "webhook",
    url: "https://belegt.example/api/dokumente",
    headerNames: ["Authorization"],
    fileField: "datei",
    params: {},
    enabled: true,
    createdAt: daysAgo(40),
  },
  {
    id: "haben",
    name: "Haben",
    kind: "webhook",
    url: "https://haben.example/api/v1/belege",
    headerNames: ["Authorization"],
    fileField: "datei",
    params: { externalSource: "abgeholt", externalId: "{{recipe}}:{{invoice_id}}" },
    enabled: true,
    createdAt: daysAgo(40),
  },
];

/** Zustellungen einer Rechnung: an Haben (die jüngsten warten noch), ins Archiv Belegt sofort */
const sampleDeliveries = (
  invoiceNumber: string,
  id: string,
  age: number,
): DemoState["deliveries"] => [
  {
    id: `zustellung-${invoiceNumber}`,
    webhookId: "haben",
    invoiceId: id,
    status: age < 2 ? "pending" : "sent",
    attempts: 1,
    nextAttemptAt: daysAgo(-0.01),
    responseStatus: age < 2 ? null : 201,
    lastError: age < 2 ? "Haben nicht erreichbar (Zeitüberschreitung)" : null,
    createdAt: daysAgo(age),
    deliveredAt: age < 2 ? null : daysAgo(age - 0.5),
  },
  {
    id: `archiv-${invoiceNumber}`,
    webhookId: "belegt",
    invoiceId: id,
    status: "sent",
    attempts: 1,
    nextAttemptAt: daysAgo(-0.01),
    responseStatus: 201,
    lastError: null,
    createdAt: daysAgo(age),
    deliveredAt: daysAgo(age > 10 ? age - 1 : 0.1),
  },
];

export function initialState(): DemoState {
  const state: DemoState = {
    accounts: [],
    runs: [],
    invoices: [],
    webhooks: [],
    deliveries: [],
  };
  state.webhooks.push(...sampleWebhooks());
  for (const [i, sample] of SAMPLES.entries()) {
    const accountId = `konto-${sample.recipe}`;
    const runId = `lauf-${sample.recipe}`;
    const status = sample.recipe === "smartmobil-de" ? "login_required" : "ok";
    state.runs.push({
      id: runId,
      accountId,
      recipeId: sample.recipe,
      recipeVersion: recipes.find((r) => r.id === sample.recipe)?.version ?? "1.0.0",
      status,
      since: isoDaysAgo(365),
      found: sample.invoices.length + 4,
      downloaded: status === "ok" ? sample.invoices.length : 0,
      skipped: status === "ok" ? 4 : 0,
      errors: [],
      log: [
        "Sitzung geladen",
        "Rechnungen gelesen",
        status === "ok" ? "fertig" : "Anmeldung nötig",
      ],
      startedAt: daysAgo(0.02 * (i + 1)),
      finishedAt: daysAgo(0.02 * (i + 1)),
      prompt: null,
    });
    state.accounts.push({
      id: accountId,
      recipeId: sample.recipe,
      name: sample.name,
      secretNames: sample.recipe === "cloudflare" ? ["token"] : [],
      // Die Sitzung des Handyvertrags ist älter als der Abruf: nächster Schritt „Anmelden“
      sessionSavedAt:
        sample.recipe === "cloudflare" ? null : daysAgo(sample.recipe === "smartmobil-de" ? 40 : 2),
      startDate: isoDaysAgo(425),
      login: null,
      createdAt: daysAgo(60),
      lastRunId: runId,
    });
    for (const [invoiceNumber, age, total, currency, title] of sample.invoices) {
      const id = `rechnung-${invoiceNumber}`;
      state.invoices.push({
        id,
        recipeId: sample.recipe,
        accountId,
        runId,
        invoiceId: invoiceNumber,
        date: isoDaysAgo(age),
        total: total,
        currency: currency,
        title: title,
        kind: "pdf",
        sha256: "",
        size: 0,
        originalFilename: null,
        fetchedAt: daysAgo(age > 10 ? age - 1 : 0.1),
      });
      state.deliveries.push(...sampleDeliveries(invoiceNumber, id, age));
    }
  }
  return state;
}
