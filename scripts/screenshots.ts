/**
 * Screenshots für README, Doku und speicherstadt.org, mit ausgedachten Beispieldaten (nie echte
 * Rechnungen): `bun run build && bun scripts/screenshots.ts`.
 * Schreibt docs/assets/screenshots/{konten,rechnungen,weitergabe,rezepte,rezept-erstellen,ki}-{hell,dunkel}.png,
 * 1280 × 800 Pixel (16:10), und unter de/ aus der deutschen Oberfläche die Bilder, die docs/de/ zeigt.
 */
import { mkdir, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { isNotNull } from "drizzle-orm";
import { chromium } from "playwright";
import de from "../messages/de.json";
import en from "../messages/en.json";
import { createApp } from "../src/server/app.ts";
import { openDb } from "../src/server/db/index.ts";
import { accounts, deliveries, invoices, runs } from "../src/server/db/schema.ts";
import { storeInvoiceFile } from "../src/server/storage.ts";
import { exampleValues, targetFromTemplate } from "../src/ui/target-template.ts";

// Englische Oberfläche wie die Doku, deutsche für die deutschen Seiten, beide mit deutschen Beispieldaten; die
// Beschriftungen kommen aus messages/
const root = join(import.meta.dirname, "..");
const dataDir = join(root, ".test-data", "screenshots");
const outDir = join(root, "docs", "assets", "screenshots");
await rm(dataDir, { recursive: true, force: true });
await rm(join(outDir, "de"), { recursive: true, force: true });
await mkdir(join(outDir, "de"), { recursive: true });

const germanDir = join(root, "docs", "de");
const germanPages = (
  await Promise.all(
    (await readdir(germanDir)).map((name) => Bun.file(join(germanDir, name)).text()),
  )
).join("\n");

const { app, service, close } = await createApp({
  dataDir,
  recipesDir: join(root, "recipes"),
  targetsDir: join(root, "targets"),
  uiDir: join(root, "dist"),
  deliveryIntervalMs: 0,
});
const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: app.fetch });
const db = openDb(join(dataDir, "abgeholt.db"));

const pdf = (text: string) => new TextEncoder().encode(`%PDF-1.4\n% ${text}\n%%EOF\n`);
const tage = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const datum = (n: number) => tage(n).slice(0, 10);

// Konten mit Sitzung bzw. Token; Rechnungen mit ausgedachten Nummern und Beträgen
const beispiel = [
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
] as const;

// Ein Ziel je Vorlage mit eigener Adresse (wie die Demo, src/ui/demo/data.ts), mit den Beispielwerten der Vorlage
const ziele = await Promise.all(
  service
    .listTargetTemplates()
    .filter((t) => t.kind === "webhook")
    .filter((t) => t.fields.some((f) => f.type === "url"))
    .map((t) => service.createWebhook(targetFromTemplate(t, exampleValues(t)))),
);

for (const [i, konto] of beispiel.entries()) {
  const account = await service.createAccount({
    recipeId: konto.recipe,
    name: konto.name,
    secrets: konto.recipe === "cloudflare" ? { token: "beispiel" } : {},
  });
  if (konto.recipe !== "cloudflare") {
    await service.importSession(account.id, {
      cookies: [
        {
          name: "beispiel",
          value: "1",
          domain: "example.org",
          path: "/",
          expires: -1,
          httpOnly: true,
          secure: true,
          sameSite: "Lax",
        },
      ],
      origins: [],
    });
  }
  const runId = crypto.randomUUID();
  const status = konto.recipe === "smartmobil-de" ? "login_required" : "ok";
  db.insert(runs)
    .values({
      id: runId,
      accountId: account.id,
      recipeId: konto.recipe,
      recipeVersion: "1.0.0",
      status,
      since: datum(365),
      found: konto.invoices.length + 4,
      downloaded: status === "ok" ? konto.invoices.length : 0,
      skipped: status === "ok" ? 4 : 0,
      startedAt: tage(0.02 * (i + 1)),
      finishedAt: tage(0.02 * (i + 1)),
    })
    .run();
  for (const [nummer, alter, betrag, waehrung, titel] of konto.invoices) {
    const stored = await storeInvoiceFile(dataDir, konto.recipe, nummer, "pdf", pdf(nummer));
    const id = crypto.randomUUID();
    db.insert(invoices)
      .values({
        id,
        recipeId: konto.recipe,
        accountId: account.id,
        runId,
        invoiceId: nummer,
        date: datum(alter),
        total: betrag,
        currency: waehrung,
        title: titel,
        kind: "pdf",
        ...stored,
        fetchedAt: tage(alter > 10 ? alter - 1 : 0.1),
      })
      .run();
    // An das letzte Ziel warten die jüngsten noch, bei den anderen kommt jede Rechnung gleich an
    for (const [n, ziel] of ziele.entries()) {
      const wartet = n === ziele.length - 1 && alter < 2;
      db.insert(deliveries)
        .values({
          id: crypto.randomUUID(),
          webhookId: ziel.id,
          invoiceId: id,
          status: wartet ? "pending" : "sent",
          attempts: 1,
          responseStatus: wartet ? null : 201,
          deliveredAt: wartet ? null : tage(alter > 10 ? alter - 1 : 0.1),
        })
        .run();
    }
  }
}

// Die Rechnungen sind schon zugestellt, also ist die Frage „An die Ziele senden?“ bei jedem Konto beantwortet;
// die Sitzungen sind älter als die Abrufe, sonst hieße der nächste Schritt „Erneut abrufen“ statt „Anmelden“
db.update(accounts).set({ released: true }).run();
db.update(accounts)
  .set({ sessionSavedAt: tage(6) })
  .where(isNotNull(accounts.sessionSavedAt))
  .run();

// Zugang für KI-Assistenten: eingeschaltet, ein Token für Claude Code
await service.setAccessEnabled(true);
await service.createAccessToken({ name: "Claude Code", scopes: ["read", "fetch"] });

const browser = await chromium.launch();
for (const [locale, texts, folder, schema, name] of [
  ["en-GB", en, "", "light", "hell"],
  ["en-GB", en, "", "dark", "dunkel"],
  ["de-DE", de, "de", "light", "hell"],
  ["de-DE", de, "de", "dark", "dunkel"],
] as const) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    colorScheme: schema,
    locale,
  });
  const shoot = async (file: string) => {
    const picture = `${file}-${name}.png`;
    if (folder && !germanPages.includes(`screenshots/${folder}/${picture}`)) return;
    await page.screenshot({ path: join(outDir, folder, picture) });
  };
  // Die Dateinamen der Bilder bleiben, wie Doku und README sie nennen
  for (const [section, ready, file] of [
    ["accounts", "list", "konten"],
    ["invoices", "table", "rechnungen"],
    ["forwarding", "list", "weitergabe"],
    ["recipes", "list", "rezepte"],
  ] as const) {
    await page.goto(`http://127.0.0.1:${server.port}/#${section}`);
    await page.getByRole("main").getByRole(ready).first().waitFor();
    await page.waitForTimeout(300);
    await shoot(file);
  }
  // Rezept erstellen: der Weg mit dem eigenen Agenten
  await page.goto(`http://127.0.0.1:${server.port}/#recipes`);
  await page.getByRole("main").getByRole("list").first().waitFor();
  await page.getByRole("button", { name: texts.recipe_create }).first().click();
  await page.getByLabel(texts.create_portal).fill("stadtwerke-musterstadt.de");
  await page.waitForTimeout(300);
  await shoot("rezept-erstellen");
  // KI-Assistenten: Token anlegen mit den Rechten, dahinter der Abschnitt unter Einstellungen
  await page.goto(`http://127.0.0.1:${server.port}/#settings/ai`);
  const ki = page.getByRole("heading", { name: texts.access_title });
  await ki.waitFor();
  await page.getByText("Claude Code").first().waitFor();
  await page.getByRole("button", { name: texts.token_create }).click();
  await page.getByRole("dialog").getByLabel(texts.token_name).fill("Claude Desktop");
  await page.waitForTimeout(300);
  await shoot("ki");
  await page.close();
}
await browser.close();
server.stop(true);
db.$client.close();
await close();
await rm(dataDir, { recursive: true, force: true });
console.log(`Screenshots in ${outDir}`);
