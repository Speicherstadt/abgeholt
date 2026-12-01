/**
 * Rezept-Vertrag: Was ein Rezept unter recipes/<id>/recipe.ts exportiert und was die App ihm gibt.
 *
 * Ein Rezept läuft deterministisch, ohne LLM. Jeder Schritt hat einen Namen (`ctx.step`), damit ein
 * Fehlerbericht sagt, wo es bricht: Rezept, Version, Schritt.
 */
import type { BrowserContext, Page } from "playwright";

/** Eine Rechnung, wie das Portal sie auflistet. */
export interface InvoiceRef {
  /** Kennung im Portal, stabil über Abrufe hinweg (Rechnungsnummer o. Ä.). */
  id: string;
  /** Rechnungsdatum als JJJJ-MM-TT. */
  date: string;
  /** Betrag in ganzen Cent, wenn die Liste ihn zeigt. */
  total?: number;
  /** Währung (ISO 4217), Vorgabe EUR. */
  currency?: string;
  /** Kurzer Titel, etwa „Bestellung 302-…“ oder „Mobilfunk November“. */
  title?: string;
  /** Was das Rezept für `download` braucht (URL, interne Kennung …). Bleibt in der App. */
  data?: unknown;
}

/** Die heruntergeladene Datei: PDF oder E-Rechnungs-XML (XRechnung, ZUGFeRD). */
export interface InvoiceFile {
  bytes: Uint8Array;
  /** Name, unter dem das Portal die Datei liefert (optional). */
  filename?: string;
}

export interface SecretSpec {
  /** Schlüssel, unter dem der Wert in `ctx.secrets` steht. */
  name: string;
  /** Beschriftung im Formular. */
  label: string;
}

export interface BaseContext {
  /** Führt einen benannten Schritt aus; ein Fehler darin nennt den Schritt. */
  step<T>(name: string, fn: () => Promise<T> | T): Promise<T>;
  /** Zeile ins Protokoll des Abrufs (keine persönlichen Daten). */
  log(message: string): void;
  /** Geheimnisse des Kontos (API-Token …), nie im Protokoll. */
  secrets: Readonly<Record<string, string>>;
  /** Bricht ab, wenn der Abruf abgebrochen wird. */
  signal: AbortSignal;
}

export interface ApiContext extends BaseContext {
  fetch: typeof fetch;
}

export interface BrowserContextForRecipe extends BaseContext {
  /** Eigener Tab im Browserprofil des Nutzers; die App schließt ihn nach dem Abruf. */
  page: Page;
  /** Kontext des Profils: Cookies der Anmeldung, `context.request` für Downloads mit Sitzung. */
  context: BrowserContext;
  /**
   * Löst `trigger` aus (etwa einen Klick auf „PDF“) und liefert die Datei, die der Browser
   * daraufhin herunterlädt.
   */
  download(trigger: () => Promise<unknown>): Promise<InvoiceFile>;
}

export interface ListOptions {
  /** Nur Rechnungen ab diesem Datum (JJJJ-MM-TT); das Rezept darf mehr liefern. */
  since: string;
}

interface RecipeMeta {
  /** Gleich dem Ordnernamen unter recipes/, z. B. `amazon-de`. */
  id: string;
  /** Anzeigename, z. B. „Amazon.de“. */
  name: string;
  /** Wird bei jeder Reparatur erhöht (semver). */
  version: string;
  /** Geheimnisse, die das Konto braucht (Token …). */
  secrets?: SecretSpec[];
}

export interface ApiRecipe extends RecipeMeta {
  kind: "api";
  listInvoices(ctx: ApiContext, options: ListOptions): Promise<InvoiceRef[]>;
  download(ctx: ApiContext, invoice: InvoiceRef): Promise<InvoiceFile>;
}

export interface BrowserRecipe extends RecipeMeta {
  kind: "browser";
  /** Ist der Nutzer im Profil angemeldet? Die App fragt das vor jedem Abruf. */
  isLoggedIn(ctx: BrowserContextForRecipe): Promise<boolean>;
  listInvoices(ctx: BrowserContextForRecipe, options: ListOptions): Promise<InvoiceRef[]>;
  download(ctx: BrowserContextForRecipe, invoice: InvoiceRef): Promise<InvoiceFile>;
}

export type Recipe = ApiRecipe | BrowserRecipe;

export function defineApiRecipe(recipe: Omit<ApiRecipe, "kind">): ApiRecipe {
  return { ...recipe, kind: "api" };
}

export function defineBrowserRecipe(recipe: Omit<BrowserRecipe, "kind">): BrowserRecipe {
  return { ...recipe, kind: "browser" };
}

/** Fehler in einem benannten Schritt: der Fehlerbericht für die Reparatur. */
export class RecipeStepError extends Error {
  constructor(
    readonly recipeId: string,
    readonly recipeVersion: string,
    readonly step: string,
    override readonly cause: unknown,
  ) {
    super(`${recipeId} ${recipeVersion}, Schritt „${step}“: ${errorMessage(cause)}`);
    this.name = "RecipeStepError";
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message.split("\n")[0] ?? error.name;
  return String(error);
}
