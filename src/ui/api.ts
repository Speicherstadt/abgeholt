/** Aufrufe der eigenen REST-API; die Typen kommen aus dem Server, damit beide Seiten passen. */
import type { Service } from "../server/service.ts";
import { getLocale } from "./paraglide/runtime.js";

export type Recipe = ReturnType<Service["listRecipes"]>[number];
export type Account = Awaited<ReturnType<Service["listAccounts"]>>[number];
export type Run = ReturnType<Service["getRun"]>;
export type Invoice = ReturnType<Service["getInvoice"]>;
export type Webhook = Awaited<ReturnType<Service["listWebhooks"]>>[number];
export type Delivery = ReturnType<Service["listDeliveries"]>[number];

export type MailSettings = NonNullable<Awaited<ReturnType<Service["getMailSettings"]>>>;

export class ApiError extends Error {}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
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

export const api = {
  recipes: () =>
    call<{ data: Recipe[]; errors: { id: string; message: string }[] }>("GET", "/recipes"),
  accounts: () => call<{ data: Account[] }>("GET", "/accounts").then((r) => r.data),
  createAccount: (body: unknown) => call<Account>("POST", "/accounts", body),
  updateAccount: (id: string, body: unknown) => call<Account>("PATCH", `/accounts/${id}`, body),
  deleteAccount: (id: string) => call<void>("DELETE", `/accounts/${id}`),
  startLogin: (id: string) => call<Account>("POST", `/accounts/${id}/login`),
  forgetSession: (id: string) => call<Account>("DELETE", `/accounts/${id}/session`),
  answer: (runId: string, promptId: string, code: string) =>
    call<Run>("POST", `/runs/${runId}/answer`, { promptId, code }),
  startRun: (accountId: string, since?: string) =>
    call<Run>("POST", `/accounts/${accountId}/runs`, since ? { since } : {}),
  runs: (accountId: string) =>
    call<{ data: Run[] }>("GET", `/runs?accountId=${encodeURIComponent(accountId)}&limit=20`).then(
      (r) => r.data,
    ),
  invoices: () =>
    call<{ data: Invoice[]; total: number }>("GET", "/invoices?limit=500").then((r) => r.data),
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
  deliveries: () => call<{ data: Delivery[] }>("GET", "/deliveries?limit=200").then((r) => r.data),
  retryDelivery: (id: string) => call<Delivery>("POST", `/deliveries/${id}/retry`),
};

export const fileUrl = (invoiceId: string, download = false) =>
  `/api/v1/invoices/${invoiceId}/file${download ? "?download=1" : ""}`;

/** Sprache der Oberfläche als Locale für Datum und Betrag (Englisch mit europäischem Datum) */
const intl = () => (getLocale() === "en" ? "en-GB" : "de-DE");

export const euro = (cents: number | null, currency: string | null) =>
  cents === null
    ? ""
    : new Intl.NumberFormat(intl(), { style: "currency", currency: currency ?? "EUR" }).format(
        cents / 100,
      );

export const datum = (iso: string | null) =>
  iso ? new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString(intl()) : "";

export const zeit = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(intl(), { dateStyle: "short", timeStyle: "short" }) : "";
