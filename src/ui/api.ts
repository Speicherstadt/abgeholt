/** Aufrufe der eigenen REST-API; die Typen kommen aus dem Server, damit beide Seiten passen. */
import type { Service } from "../server/service.ts";
import { getLocale } from "./paraglide/runtime.js";

export type Recipe = ReturnType<Service["listRecipes"]>[number];
export type Account = Awaited<ReturnType<Service["listAccounts"]>>[number];
export type Run = ReturnType<Service["getRun"]>;
export type Invoice = ReturnType<Service["getInvoice"]>;
export type Webhook = Awaited<ReturnType<Service["listWebhooks"]>>[number];
export type Delivery = ReturnType<Service["listDeliveries"]>[number];

export type AccessSettings = Awaited<ReturnType<Service["getAccessSettings"]>>;
export type AccessToken = AccessSettings["tokens"][number];
export type TokenScope = AccessToken["scopes"][number];

export type Schedule = Awaited<ReturnType<Service["getSchedule"]>>;
export type RecipeTest = Awaited<ReturnType<Service["testRecipe"]>>;
export type RecipeSubmission = Awaited<ReturnType<Service["getSubmission"]>>;
export type WindowSettings = Awaited<ReturnType<Service["getWindowSettings"]>>;

export type MailSettings = NonNullable<Awaited<ReturnType<Service["getMailSettings"]>>>;

class ApiError extends Error {}

/** Die Demo (Build mit VITE_DEMO=1) beantwortet die Aufrufe im Browser; main.tsx lädt sie vor dem Start */
type Demo = typeof import("./demo/api.ts");
let demo: Demo | null = null;
export const demoStarten = (modul: Demo) => {
  demo = modul;
};
export const istDemo = () => demo !== null;

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (demo) return demo.demoAntwort<T>(method, path, body);
  const response = await fetch(`/api/v1${path}`, {
    method,
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.status === 204) return undefined as T;
  const data = (await response.json().catch(() => null)) as { error?: { message: string } } | null;
  if (!response.ok) throw new ApiError(data?.error?.message ?? `HTTP ${response.status}`);
  return data as T;
}

/** So viele Rechnungen lädt die Oberfläche auf einmal; Suche und Filter laufen über diese */
export const RECHNUNGEN_GRENZE = 500;

export const api = {
  recipes: () =>
    call<{ data: Recipe[]; errors: { id: string; message: string }[] }>("GET", "/recipes"),
  recipeSource: (id: string) =>
    call<{ id: string; herkunft: "eingebaut" | "eigen"; quelle: string; readme: string | null }>(
      "GET",
      `/recipes/${encodeURIComponent(id)}/source`,
    ),
  testRecipe: (id: string) =>
    call<RecipeTest>("POST", `/recipes/${encodeURIComponent(id)}/test`, {}),
  submission: (id: string) =>
    call<RecipeSubmission>("GET", `/recipes/${encodeURIComponent(id)}/submission`),
  startSubmission: (id: string, fundeGeprueft: boolean) =>
    call<RecipeSubmission>("POST", `/recipes/${encodeURIComponent(id)}/submission`, {
      fundeGeprueft,
    }),
  deleteRecipe: (id: string) => call<void>("DELETE", `/recipes/${encodeURIComponent(id)}`),
  accounts: () => call<{ data: Account[] }>("GET", "/accounts").then((r) => r.data),
  createAccount: (body: unknown) => call<Account>("POST", "/accounts", body),
  updateAccount: (id: string, body: unknown) => call<Account>("PATCH", `/accounts/${id}`, body),
  deleteAccount: (id: string) => call<void>("DELETE", `/accounts/${id}`),
  startLogin: (id: string) => call<Account>("POST", `/accounts/${id}/login`),
  forgetSession: (id: string) => call<Account>("DELETE", `/accounts/${id}/session`),
  answer: (runId: string, promptId: string, code: string) =>
    call<Run>("POST", `/runs/${runId}/answer`, { promptId, code }),
  startAll: () => call<{ queued: number }>("POST", "/runs/all"),
  overview: () =>
    call<{ accountsNeedingAttention: number; failedDeliveries: number; fetchingAll: boolean }>(
      "GET",
      "/overview",
    ),
  startRun: (accountId: string, since?: string) =>
    call<Run>("POST", `/accounts/${accountId}/runs`, since ? { since } : {}),
  runs: (accountId: string) =>
    call<{ data: Run[] }>("GET", `/runs?accountId=${encodeURIComponent(accountId)}&limit=20`).then(
      (r) => r.data,
    ),
  invoices: () =>
    call<{ data: Invoice[]; total: number }>("GET", `/invoices?limit=${RECHNUNGEN_GRENZE}`),
  webhooks: () =>
    call<{ data: Webhook[]; placeholders: Record<string, string> }>("GET", "/webhooks"),
  createWebhook: (body: unknown) => call<Webhook>("POST", "/webhooks", body),
  updateWebhook: (id: string, body: unknown) => call<Webhook>("PATCH", `/webhooks/${id}`, body),
  deleteWebhook: (id: string) => call<void>("DELETE", `/webhooks/${id}`),
  sendExisting: (id: string) => call<{ queued: number }>("POST", `/webhooks/${id}/send-existing`),
  mailSettings: () =>
    call<{ data: MailSettings | null; presets: Record<string, { host: string; port: number }> }>(
      "GET",
      "/settings/mail",
    ),
  saveMailSettings: (body: unknown) => call<MailSettings>("PUT", "/settings/mail", body),
  deleteMailSettings: () => call<void>("DELETE", "/settings/mail"),
  testMail: () => call<{ messages: number }>("POST", "/settings/mail/test"),
  windowSettings: () => call<WindowSettings>("GET", "/settings/window"),
  saveWindowSettings: (oeffnen: WindowSettings["oeffnen"]) =>
    call<WindowSettings>("PUT", "/settings/window", { oeffnen }),
  schedule: () => call<Schedule>("GET", "/settings/schedule"),
  saveSchedule: (aktiv: boolean, uhrzeit: string) =>
    call<Schedule>("PUT", "/settings/schedule", { aktiv, uhrzeit }),
  access: () => call<AccessSettings>("GET", "/settings/access"),
  setAccess: (enabled: boolean) => call<AccessSettings>("PUT", "/settings/access", { enabled }),
  createToken: (name: string, scopes: TokenScope[]) =>
    call<AccessToken & { token: string }>("POST", "/settings/access/tokens", { name, scopes }),
  revokeToken: (id: string) => call<void>("DELETE", `/settings/access/tokens/${id}`),
  deliveries: () => call<{ data: Delivery[] }>("GET", "/deliveries?limit=200").then((r) => r.data),
  retryDelivery: (id: string) => call<Delivery>("POST", `/deliveries/${id}/retry`),
};

export const fileUrl = (invoiceId: string, download = false) =>
  demo
    ? demo.demoDatei(invoiceId)
    : `/api/v1/invoices/${invoiceId}/file${download ? "?download=1" : ""}`;

/**
 * Rechnung herunterladen, ohne sichtbaren Link: im App-Fenster zeigt Chrome sonst beim Überfahren unten links die
 * Adresse (localhost:4317/…). Der Server schickt das PDF als Anhang mit Dateinamen.
 */
export function herunterladen(invoiceId: string) {
  const a = document.createElement("a");
  a.href = fileUrl(invoiceId, true);
  if (demo) a.download = `${invoiceId}.pdf`;
  a.click();
}

/** Sprache der Oberfläche als Locale für Datum und Betrag */
const intl = () => (getLocale() === "en" ? "en-GB" : "de-DE");

/** Ein Datumsformat überall: 01.12.2026, auf Englisch 1 Dec 2026 (eindeutig, anders als 01/12/2026) */
const datumsFormat = (): Intl.DateTimeFormatOptions =>
  getLocale() === "en"
    ? { day: "numeric", month: "short", year: "numeric" }
    : { day: "2-digit", month: "2-digit", year: "numeric" };

export const euro = (cents: number | null, currency: string | null) =>
  cents === null
    ? ""
    : new Intl.NumberFormat(intl(), { style: "currency", currency: currency ?? "EUR" }).format(
        cents / 100,
      );

export const datum = (iso: string | null) =>
  iso
    ? new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString(
        intl(),
        datumsFormat(),
      )
    : "";

export const zeit = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString(intl(), {
        ...datumsFormat(),
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

/** Monat einer Rechnung als Schlüssel (2026-11) und lesbar (November 2026) */
export const monat = (iso: string) =>
  new Date(`${iso.slice(0, 7)}-01T00:00:00`).toLocaleDateString(intl(), {
    month: "long",
    year: "numeric",
  });
