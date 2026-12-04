/**
 * Ausgedachte Daten der Demo (speicherstadt.org/abgeholt/demo/): dieselben Konten und Nummern wie die Screenshots
 * (scripts/screenshots.ts), nie echte Rechnungen. Zeiten relativ zu jetzt, damit die Demo immer frisch aussieht.
 */

import type { Account, Delivery, Invoice, Recipe, Run, Webhook } from "../api.ts";

export const vor = (tage: number) => new Date(Date.now() - tage * 86_400_000).toISOString();
const tag = (tage: number) => vor(tage).slice(0, 10);

// Alle Rezepte des Repos, Angaben aus dem Quelltext gelesen: der Katalog der Demo zeigt, was es wirklich gibt
const quellen = import.meta.glob<string>("../../../recipes/*/recipe.ts", {
  query: "?raw",
  import: "default",
  eager: true,
});
const readmes = import.meta.glob<string>("../../../recipes/*/README.md", {
  query: "?raw",
  import: "default",
  eager: true,
});

export const recipes: Recipe[] = Object.entries(quellen).map(([pfad, quelle]) => {
  const ordner = pfad.split("/").at(-2) ?? "";
  const feld = (name: string) => quelle.match(new RegExp(`${name}: "([^"]+)"`))?.[1];
  const kind = quelle.includes("defineApiRecipe") ? "api" : "browser";
  const secrets = [...quelle.matchAll(/\{ name: "([^"]+)", label: "([^"]+)" \}/g)].map((t) => ({
    name: t[1]!,
    label: t[2]!,
  }));
  return {
    id: feld("id") ?? ordner,
    name: feld("name") ?? ordner,
    kind,
    version: feld("version") ?? "1.0.0",
    readme: readmes[pfad.replace("recipe.ts", "README.md")] ?? null,
    secrets,
    autoLogin: kind === "browser" && /\basync login\(/.test(quelle),
    herkunft: "eingebaut" as const,
    hosts: [],
  };
});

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
    recipe: "smartmobil-de",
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
/** Belegt als Archiv und Haben als Buchhaltung, wie nach „Belegt anbinden“ und „Haben anbinden“ */
const ziele = (): Zustand["webhooks"] => [
  {
    id: "belegt",
    name: "Belegt",
    url: "https://belegt.example/api/dokumente",
    headerNames: ["Authorization"],
    fileField: "datei",
    params: {},
    enabled: true,
    createdAt: vor(40),
  },
  {
    id: "haben",
    name: "Haben",
    url: "https://haben.example/api/v1/belege",
    headerNames: ["Authorization"],
    fileField: "datei",
    params: { externalSource: "abgeholt", externalId: "{{recipe}}:{{invoice_id}}" },
    enabled: true,
    createdAt: vor(40),
  },
];

/** Zustellungen einer Rechnung: an Haben (die jüngsten warten noch), ins Archiv Belegt sofort */
const zustellungen = (nummer: string, id: string, alter: number): Zustand["deliveries"] => [
  {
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
  },
  {
    id: `archiv-${nummer}`,
    webhookId: "belegt",
    invoiceId: id,
    status: "sent",
    attempts: 1,
    nextAttemptAt: vor(-0.01),
    responseStatus: 201,
    lastError: null,
    createdAt: vor(alter),
    deliveredAt: vor(alter > 10 ? alter - 1 : 0.1),
  },
];

export function anfang(): Zustand {
  const z: Zustand = {
    accounts: [],
    runs: [],
    invoices: [],
    webhooks: [],
    deliveries: [],
    mail: null,
  };
  z.webhooks.push(...ziele());
  for (const [i, konto] of beispiel.entries()) {
    const accountId = `konto-${konto.recipe}`;
    const runId = `lauf-${konto.recipe}`;
    const status = konto.recipe === "smartmobil-de" ? "login_required" : "ok";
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
        konto.recipe === "cloudflare" ? null : vor(konto.recipe === "smartmobil-de" ? 40 : 2),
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
      z.deliveries.push(...zustellungen(nummer, id, alter));
    }
  }
  return z;
}
