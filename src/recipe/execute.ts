/**
 * Führt ein Rezept aus: anmelden prüfen, Rechnungen auflisten, neue herunterladen.
 * Ohne Datenbank; was schon abgeholt ist und wohin eine Datei geht, sagt der Aufrufer.
 */
import { type Browser, chromium } from "playwright";
import {
  type ApiContext,
  type BaseContext,
  type BrowserContextForRecipe,
  errorMessage,
  type InvoiceFile,
  type InvoiceRef,
  type Recipe,
  RecipeStepError,
} from "./contract.ts";
import { detectFileKind, type FileKind } from "./file-kind.ts";

export interface ExecuteOptions {
  recipe: Recipe;
  secrets: Record<string, string>;
  /** CDP-Endpunkt des Browserprofils, nur für Browser-Rezepte (z. B. http://127.0.0.1:9223). */
  cdpEndpoint?: string | null;
  since: string;
  /** Schon abgeholt? Dann lädt der Abruf die Rechnung nicht erneut. */
  isKnown(invoiceId: string): boolean;
  /** Neue Rechnung mit Datei; der Aufrufer speichert sie. */
  onInvoice(invoice: InvoiceRef, file: InvoiceFile & { kind: FileKind }): Promise<void>;
  log?(line: string): void;
  signal?: AbortSignal;
  fetch?: typeof fetch;
}

export type ExecuteResult =
  | { status: "ok"; found: number; downloaded: number; skipped: number; errors: [] }
  | { status: "login_required"; found: 0; downloaded: 0; skipped: 0; errors: [] }
  | {
      status: "failed";
      found: number;
      downloaded: number;
      skipped: number;
      errors: { step: string; message: string; invoiceId?: string }[];
    };

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

export async function executeRecipe(options: ExecuteOptions): Promise<ExecuteResult> {
  const { recipe } = options;
  const log = options.log ?? (() => {});
  const signal = options.signal ?? new AbortController().signal;

  const base: BaseContext = {
    secrets: Object.freeze({ ...options.secrets }),
    signal,
    log,
    async step(name, fn) {
      if (signal.aborted) throw new RecipeStepError(recipe.id, recipe.version, name, "abgebrochen");
      log(`→ ${name}`);
      try {
        return await fn();
      } catch (error) {
        if (error instanceof RecipeStepError) throw error;
        throw new RecipeStepError(recipe.id, recipe.version, name, error);
      }
    },
  };

  const missing = (recipe.secrets ?? []).filter((s) => !options.secrets[s.name]);
  if (missing.length > 0) {
    return failed(0, 0, 0, [
      {
        step: "Konto prüfen",
        message: `Geheimnis fehlt: ${missing.map((s) => s.label).join(", ")}`,
      },
    ]);
  }

  if (recipe.kind === "api") {
    const ctx: ApiContext = { ...base, fetch: options.fetch ?? fetch };
    return run(ctx, recipe, options, log);
  }

  if (!options.cdpEndpoint) {
    return failed(0, 0, 0, [
      { step: "Browser verbinden", message: "Kein CDP-Endpunkt für das Browserprofil eingetragen" },
    ]);
  }
  let browser: Browser;
  try {
    browser = await chromium.connectOverCDP(options.cdpEndpoint, { timeout: 10_000 });
  } catch (error) {
    return failed(0, 0, 0, [
      {
        step: "Browser verbinden",
        message: `Browser unter ${options.cdpEndpoint} nicht erreichbar – läuft er mit --remote-debugging-port? (${errorMessage(error)})`,
      },
    ]);
  }
  const context = browser.contexts()[0] ?? (await browser.newContext());
  const page = await context.newPage();
  try {
    const ctx: BrowserContextForRecipe = {
      ...base,
      page,
      context,
      async download(trigger) {
        const [download] = await Promise.all([page.waitForEvent("download"), trigger()]);
        // createReadStream geht auch über CDP; path() nicht, wenn der Browser nicht von uns kommt
        const stream = await download.createReadStream();
        const chunks: Buffer[] = [];
        for await (const chunk of stream) chunks.push(chunk as Buffer);
        return {
          bytes: new Uint8Array(Buffer.concat(chunks)),
          filename: download.suggestedFilename(),
        };
      },
    };
    let loggedIn: boolean;
    try {
      loggedIn = await ctx.step("Anmeldung prüfen", () => recipe.isLoggedIn(ctx));
    } catch (error) {
      return failed(0, 0, 0, [stepError(error)]);
    }
    if (!loggedIn) {
      log(`Nicht angemeldet: Bitte im Browserprofil bei ${recipe.name} anmelden.`);
      return { status: "login_required", found: 0, downloaded: 0, skipped: 0, errors: [] };
    }
    return await run(ctx, recipe, options, log);
  } finally {
    await page.close().catch(() => {});
    // Trennt nur die Verbindung; der Browser des Nutzers läuft weiter
    await browser.close().catch(() => {});
  }
}

async function run<C extends ApiContext | BrowserContextForRecipe>(
  ctx: C,
  recipe: Recipe,
  options: ExecuteOptions,
  log: (line: string) => void,
): Promise<ExecuteResult> {
  let invoices: InvoiceRef[];
  try {
    // Je nach Art passt ctx zum Rezept; TypeScript sieht die Verbindung über die Union nicht
    invoices = await (recipe.listInvoices as (c: C, o: { since: string }) => Promise<InvoiceRef[]>)(
      ctx,
      { since: options.since },
    );
  } catch (error) {
    return failed(0, 0, 0, [stepError(error)]);
  }

  const errors: { step: string; message: string; invoiceId?: string }[] = [];
  const valid: InvoiceRef[] = [];
  const seen = new Set<string>();
  for (const invoice of invoices) {
    if (!invoice || typeof invoice.id !== "string" || invoice.id === "") {
      errors.push({ step: "Rechnungen auflisten", message: "Rechnung ohne id" });
    } else if (!isoDate.test(invoice.date)) {
      errors.push({
        step: "Rechnungen auflisten",
        message: `Datum „${invoice.date}“ ist nicht JJJJ-MM-TT`,
        invoiceId: invoice.id,
      });
    } else if (!seen.has(invoice.id)) {
      seen.add(invoice.id);
      valid.push(invoice);
    }
  }
  log(`${valid.length} Rechnungen gefunden`);

  let downloaded = 0;
  let skipped = 0;
  for (const invoice of valid) {
    if (invoice.date < options.since) {
      skipped++;
      continue;
    }
    if (options.isKnown(invoice.id)) {
      skipped++;
      continue;
    }
    try {
      const file = await (recipe.download as (c: C, i: InvoiceRef) => Promise<InvoiceFile>)(
        ctx,
        invoice,
      );
      const kind = detectFileKind(file.bytes);
      if (!kind) {
        throw new RecipeStepError(
          recipe.id,
          recipe.version,
          "Datei prüfen",
          "Download ist weder PDF noch XML",
        );
      }
      await options.onInvoice(invoice, { ...file, kind });
      downloaded++;
    } catch (error) {
      errors.push({ ...stepError(error), invoiceId: invoice.id });
    }
  }
  if (errors.length > 0) return failed(valid.length, downloaded, skipped, errors);
  return { status: "ok", found: valid.length, downloaded, skipped, errors: [] };
}

function stepError(error: unknown): { step: string; message: string } {
  if (error instanceof RecipeStepError)
    return { step: error.step, message: errorMessage(error.cause) };
  return { step: "unbekannt", message: errorMessage(error) };
}

function failed(
  found: number,
  downloaded: number,
  skipped: number,
  errors: { step: string; message: string; invoiceId?: string }[],
): ExecuteResult {
  return { status: "failed", found, downloaded, skipped, errors };
}
