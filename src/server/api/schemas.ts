/** Schemas und Bausteine der REST-API (OpenAPI über Zod). */
import { z } from "@hono/zod-openapi";

const ErrorBody = z
  .object({ error: z.object({ code: z.string(), message: z.string() }) })
  .openapi("Error");

const RunError = z.object({
  step: z.string(),
  message: z.string(),
  invoiceId: z.string().optional(),
});
export const Run = z
  .object({
    id: z.string(),
    accountId: z.string(),
    recipeId: z.string(),
    recipeVersion: z.string(),
    status: z.enum(["running", "waiting", "ok", "failed", "login_required"]),
    since: z.string(),
    found: z.number().int(),
    downloaded: z.number().int(),
    skipped: z.number().int(),
    errors: z.array(RunError),
    log: z.array(z.string()),
    startedAt: z.string(),
    finishedAt: z.string().nullable(),
    prompt: z
      .object({ id: z.string(), kind: z.enum(["code"]), label: z.string() })
      .nullable()
      .describe("Offene Frage an den Nutzer, solange der Status waiting ist"),
  })
  .openapi("Run");

export const Recipe = z
  .object({
    id: z.string(),
    name: z.string(),
    version: z.string(),
    kind: z.enum(["api", "browser"]),
    secrets: z.array(z.object({ name: z.string(), label: z.string() })),
    autoLogin: z.boolean().describe("Kann sich mit hinterlegten Zugangsdaten selbst anmelden"),
    readme: z.string().nullable(),
    origin: z
      .enum(["builtin", "own"])
      .describe("own: im Datenordner, überdeckt ein eingebautes gleicher Kennung"),
    hosts: z.array(z.string()).describe("Domains, die das Rezept aufruft (Angabe, keine Sperre)"),
    country: z
      .string()
      .nullable()
      .describe(
        "Land aus dem Ordner (recipes/<land>/), etwa de oder uk; null für ein globales Rezept",
      ),
  })
  .openapi("Recipe");

export const Account = z
  .object({
    id: z.string(),
    recipeId: z.string(),
    name: z.string(),
    secretNames: z.array(z.string()),
    sessionSavedAt: z.string().nullable(),
    startDate: z
      .string()
      .nullable()
      .describe(
        "Erster Tag, ab dem Abrufe ohne since Rechnungen holen (YYYY-MM-DD); null: ein Jahr vor dem ersten Abruf",
      ),
    login: z
      .object({
        status: z.enum(["open", "ok", "cancelled", "timeout", "failed"]),
        message: z.string().nullable(),
      })
      .nullable()
      .describe("Stand des Login-Fensters seit dem Start der App"),
    createdAt: z.string(),
    lastRun: Run.nullable(),
  })
  .openapi("Account");

const secrets = z
  .record(z.string(), z.string().max(4000))
  .optional()
  .describe(
    "Geheimnisse des Rezepts und Zugangsdaten (login.username, login.password, login.totp); leer behält, - löscht",
  );
export const AccountCreate = z
  .object({
    recipeId: z.string(),
    name: z.string().min(1).max(100),
    secrets,
    startDate: z
      .string()
      .date()
      .optional()
      .describe(
        "Erster Tag, ab dem Rechnungen geholt werden (YYYY-MM-DD); später nicht änderbar. Ohne: ein Jahr vor dem ersten Abruf",
      ),
  })
  .strict()
  .openapi("AccountCreate");
export const AccountUpdate = z
  .object({
    name: z.string().min(1).max(100).optional(),
    secrets,
  })
  .strict()
  .openapi("AccountUpdate");

const Delivery = z.object({
  id: z.string(),
  webhookId: z.string(),
  status: z.enum(["pending", "sent", "failed"]),
  attempts: z.number().int(),
  responseStatus: z.number().int().nullable(),
  lastError: z.string().nullable(),
});

export const Invoice = z
  .object({
    id: z.string(),
    recipeId: z.string(),
    accountId: z.string().nullable(),
    runId: z.string().nullable(),
    invoiceId: z.string(),
    date: z.string(),
    total: z.number().int().nullable(),
    currency: z.string().nullable(),
    title: z.string().nullable(),
    kind: z.enum(["pdf", "xml"]),
    sha256: z.string(),
    size: z.number().int(),
    originalFilename: z.string().nullable(),
    fetchedAt: z.string(),
    deliveries: z.array(Delivery),
  })
  .openapi("Invoice");

const stringMap = z.record(z.string().min(1).max(200), z.string().max(2000));
export const Webhook = z
  .object({
    id: z.string(),
    name: z.string(),
    url: z.string(),
    headerNames: z.array(z.string()),
    fileField: z.string(),
    params: stringMap,
    enabled: z.boolean(),
    createdAt: z.string(),
    deliveries: z.record(z.string(), z.number().int()),
  })
  .openapi("Webhook");
export const WebhookCreate = z
  .object({
    name: z.string().min(1).max(100),
    url: z.string().min(1).max(2000),
    headers: stringMap.optional(),
    fileField: z.string().max(100).optional(),
    params: stringMap.optional(),
    enabled: z.boolean().optional(),
  })
  .strict()
  .openapi("WebhookCreate");
export const WebhookUpdate = WebhookCreate.partial().strict().openapi("WebhookUpdate");

export const DeliveryListItem = Delivery.extend({
  invoiceId: z.string(),
  nextAttemptAt: z.string(),
  createdAt: z.string(),
  deliveredAt: z.string().nullable(),
  recipeId: z.string(),
  externalInvoiceId: z.string(),
  date: z.string(),
  accountName: z.string().nullable(),
}).openapi("Delivery");

export const idParam = z.object({ id: z.string().openapi({ param: { name: "id", in: "path" } }) });
export const json = <T extends z.ZodType>(schema: T, description = "OK") => ({
  content: { "application/json": { schema } },
  description,
});
export const errors = {
  400: json(ErrorBody, "Eingabe ungültig"),
  404: json(ErrorBody, "Nicht gefunden"),
  409: json(ErrorBody, "Konflikt"),
};
export const body = <T extends z.ZodType>(schema: T) => ({
  body: { content: { "application/json": { schema } }, required: true },
});
