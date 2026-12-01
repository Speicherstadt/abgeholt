/**
 * REST unter /api/v1 mit OpenAPI-Beschreibung (/api/v1/openapi.json). Die eigene UI nutzt dieselbe
 * API. Abgeholt läuft lokal ohne Anmeldung; geschützt wird über die Bindung an 127.0.0.1 und eine
 * Prüfung von Host und Origin (localGuard), damit keine Webseite im Browser die API aufruft.
 */
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import type { Context, MiddlewareHandler } from "hono";
import { contentTypes } from "../recipe/file-kind.ts";
import { mailPresets } from "./mail.ts";
import { type Service, ServiceError } from "./service.ts";
import { placeholders } from "./webhook/template.ts";

const ErrorBody = z
  .object({ error: z.object({ code: z.string(), message: z.string() }) })
  .openapi("Error");

const RunError = z.object({
  step: z.string(),
  message: z.string(),
  invoiceId: z.string().optional(),
});
const Run = z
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

const Recipe = z
  .object({
    id: z.string(),
    name: z.string(),
    version: z.string(),
    kind: z.enum(["api", "browser"]),
    secrets: z.array(z.object({ name: z.string(), label: z.string() })),
    autoLogin: z.boolean().describe("Kann sich mit hinterlegten Zugangsdaten selbst anmelden"),
    readme: z.string().nullable(),
  })
  .openapi("Recipe");

const Account = z
  .object({
    id: z.string(),
    recipeId: z.string(),
    name: z.string(),
    secretNames: z.array(z.string()),
    sessionSavedAt: z.string().nullable(),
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
const AccountCreate = z
  .object({
    recipeId: z.string(),
    name: z.string().min(1).max(100),
    secrets,
  })
  .strict()
  .openapi("AccountCreate");
const AccountUpdate = z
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

const Invoice = z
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
const Webhook = z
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
const WebhookCreate = z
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
const WebhookUpdate = WebhookCreate.partial().strict().openapi("WebhookUpdate");

const DeliveryListItem = Delivery.extend({
  invoiceId: z.string(),
  nextAttemptAt: z.string(),
  createdAt: z.string(),
  deliveredAt: z.string().nullable(),
  recipeId: z.string(),
  externalInvoiceId: z.string(),
  date: z.string(),
}).openapi("Delivery");

const idParam = z.object({ id: z.string().openapi({ param: { name: "id", in: "path" } }) });
const json = <T extends z.ZodType>(schema: T, description = "OK") => ({
  content: { "application/json": { schema } },
  description,
});
const errors = {
  400: json(ErrorBody, "Eingabe ungültig"),
  404: json(ErrorBody, "Nicht gefunden"),
  409: json(ErrorBody, "Konflikt"),
};
const body = <T extends z.ZodType>(schema: T) => ({
  body: { content: { "application/json": { schema } }, required: true },
});

export function createApi(service: Service) {
  const api = new OpenAPIHono({
    defaultHook: (result, c) => {
      if (!result.success) {
        const message = result.error.issues
          .map((i) => `${i.path.join(".") || "Eingabe"}: ${i.message}`)
          .join("; ");
        return c.json({ error: { code: "validation_failed", message } }, 400);
      }
    },
  });

  api.onError((error, c) => {
    if (error instanceof ServiceError) {
      const code = { 400: "validation_failed", 404: "not_found", 409: "conflict" }[error.status];
      return c.json({ error: { code, message: error.message } }, error.status);
    }
    if (error instanceof SyntaxError) {
      return c.json({ error: { code: "invalid_json", message: "Kein gültiges JSON" } }, 400);
    }
    console.error(error);
    return c.json({ error: { code: "internal_error", message: "Interner Fehler" } }, 500);
  });

  // --- Rezepte ---
  api.openapi(
    createRoute({
      method: "get",
      path: "/recipes",
      tags: ["Rezepte"],
      summary: "Rezepte auflisten (mit Ladefehlern)",
      responses: {
        200: json(
          z.object({
            data: z.array(Recipe),
            errors: z.array(z.object({ id: z.string(), message: z.string() })),
          }),
        ),
      },
    }),
    (c) => c.json({ data: service.listRecipes(), errors: service.recipeErrors }, 200),
  );

  // --- Konten ---
  api.openapi(
    createRoute({
      method: "get",
      path: "/accounts",
      tags: ["Konten"],
      summary: "Konten auflisten",
      responses: { 200: json(z.object({ data: z.array(Account) })) },
    }),
    async (c) => c.json({ data: await service.listAccounts() }, 200),
  );
  api.openapi(
    createRoute({
      method: "post",
      path: "/accounts",
      tags: ["Konten"],
      summary: "Konto anlegen",
      request: body(AccountCreate),
      responses: { 201: json(Account, "Angelegt"), ...errors },
    }),
    async (c) => c.json(await service.createAccount(c.req.valid("json")), 201),
  );
  api.openapi(
    createRoute({
      method: "get",
      path: "/accounts/{id}",
      tags: ["Konten"],
      summary: "Konto lesen",
      request: { params: idParam },
      responses: { 200: json(Account), ...errors },
    }),
    async (c) => c.json(await service.getAccount(c.req.valid("param").id), 200),
  );
  api.openapi(
    createRoute({
      method: "patch",
      path: "/accounts/{id}",
      tags: ["Konten"],
      summary: "Konto ändern (leere Geheimnisse bleiben unverändert)",
      request: { params: idParam, ...body(AccountUpdate) },
      responses: { 200: json(Account), ...errors },
    }),
    async (c) =>
      c.json(await service.updateAccount(c.req.valid("param").id, c.req.valid("json")), 200),
  );
  api.openapi(
    createRoute({
      method: "delete",
      path: "/accounts/{id}",
      tags: ["Konten"],
      summary: "Konto löschen (abgeholte Rechnungen bleiben)",
      request: { params: idParam },
      responses: { 204: { description: "Gelöscht" }, ...errors },
    }),
    (c) => {
      service.deleteAccount(c.req.valid("param").id);
      return c.body(null, 204);
    },
  );

  api.openapi(
    createRoute({
      method: "post",
      path: "/accounts/{id}/login",
      tags: ["Konten"],
      summary: "Login-Fenster öffnen; der Nutzer meldet sich dort selbst an",
      request: { params: idParam },
      responses: { 202: json(Account, "Fenster geöffnet"), ...errors },
    }),
    async (c) => c.json(await service.startLogin(c.req.valid("param").id), 202),
  );
  api.openapi(
    createRoute({
      method: "put",
      path: "/accounts/{id}/session",
      tags: ["Konten"],
      summary: "Sitzung übernehmen (Playwright storageState: cookies, origins)",
      request: {
        params: idParam,
        ...body(
          z
            .object({
              cookies: z.array(z.record(z.string(), z.unknown())),
              origins: z.array(z.record(z.string(), z.unknown())),
            })
            .openapi("Session"),
        ),
      },
      responses: { 200: json(Account), ...errors },
    }),
    async (c) =>
      c.json(
        await service.importSession(
          c.req.valid("param").id,
          c.req.valid("json") as unknown as Parameters<typeof service.importSession>[1],
        ),
        200,
      ),
  );
  api.openapi(
    createRoute({
      method: "delete",
      path: "/accounts/{id}/session",
      tags: ["Konten"],
      summary: "Gespeicherte Sitzung vergessen",
      request: { params: idParam },
      responses: { 200: json(Account), ...errors },
    }),
    async (c) => c.json(await service.forgetSession(c.req.valid("param").id), 200),
  );

  // --- Abrufe ---
  api.openapi(
    createRoute({
      method: "post",
      path: "/accounts/{id}/runs",
      tags: ["Abrufe"],
      summary: "Abruf starten; läuft im Hintergrund",
      request: {
        params: idParam,
        body: {
          content: {
            "application/json": {
              schema: z
                .object({
                  since: z
                    .string()
                    .regex(/^\d{4}-\d{2}-\d{2}$/)
                    .optional(),
                })
                .strict(),
            },
          },
          required: false,
        },
      },
      responses: { 202: json(Run, "Gestartet"), ...errors },
    }),
    async (c) => {
      const input = c.req.header("content-type")?.includes("json") ? c.req.valid("json") : {};
      return c.json(await service.startRun(c.req.valid("param").id, input ?? {}), 202);
    },
  );
  api.openapi(
    createRoute({
      method: "get",
      path: "/runs",
      tags: ["Abrufe"],
      summary: "Abrufe auflisten, neueste zuerst",
      request: {
        query: z.object({
          accountId: z.string().optional(),
          limit: z.coerce.number().int().min(1).max(500).optional(),
        }),
      },
      responses: { 200: json(z.object({ data: z.array(Run) })) },
    }),
    (c) => c.json({ data: service.listRuns(c.req.valid("query")) }, 200),
  );
  api.openapi(
    createRoute({
      method: "get",
      path: "/runs/{id}",
      tags: ["Abrufe"],
      summary: "Abruf lesen, mit Fehlerbericht (Rezept, Version, Schritt)",
      request: { params: idParam },
      responses: { 200: json(Run), ...errors },
    }),
    (c) => c.json(service.getRun(c.req.valid("param").id), 200),
  );

  api.openapi(
    createRoute({
      method: "post",
      path: "/runs/{id}/answer",
      tags: ["Abrufe"],
      summary: "Offene Frage eines Abrufs beantworten (Code per SMS/Mail)",
      request: {
        params: idParam,
        ...body(z.object({ promptId: z.string(), code: z.string().min(1).max(200) }).strict()),
      },
      responses: { 200: json(Run), ...errors },
    }),
    (c) => c.json(service.answerPrompt(c.req.valid("param").id, c.req.valid("json")), 200),
  );

  // --- Rechnungen ---
  api.openapi(
    createRoute({
      method: "get",
      path: "/invoices",
      tags: ["Rechnungen"],
      summary: "Rechnungen auflisten, neueste zuerst",
      request: {
        query: z.object({
          recipeId: z.string().optional(),
          accountId: z.string().optional(),
          limit: z.coerce.number().int().min(1).max(500).optional(),
          offset: z.coerce.number().int().min(0).optional(),
        }),
      },
      responses: {
        200: json(
          z.object({
            data: z.array(Invoice),
            total: z.number().int(),
            limit: z.number().int(),
            offset: z.number().int(),
          }),
        ),
      },
    }),
    (c) => c.json(service.listInvoices(c.req.valid("query")), 200),
  );
  api.openapi(
    createRoute({
      method: "get",
      path: "/invoices/{id}",
      tags: ["Rechnungen"],
      summary: "Rechnung lesen",
      request: { params: idParam },
      responses: { 200: json(Invoice), ...errors },
    }),
    (c) => c.json(service.getInvoice(c.req.valid("param").id), 200),
  );
  api.openapi(
    createRoute({
      method: "get",
      path: "/invoices/{id}/file",
      tags: ["Rechnungen"],
      summary: "Datei der Rechnung (PDF oder XML)",
      request: {
        params: idParam,
        query: z.object({ download: z.enum(["1"]).optional() }),
      },
      responses: {
        200: {
          description: "Die Datei",
          content: {
            "application/pdf": { schema: z.any() },
            "application/xml": { schema: z.any() },
          },
        },
        ...errors,
      },
    }),
    async (c) => {
      const file = await service.getInvoiceFile(c.req.valid("param").id);
      const disposition = c.req.valid("query").download ? "attachment" : "inline";
      return c.body(file.bytes as Uint8Array<ArrayBuffer>, 200, {
        "Content-Type": contentTypes[file.kind],
        "Content-Disposition": `${disposition}; filename="${file.filename}"`,
        "X-Content-Type-Options": "nosniff",
        // XML im Rahmen der UI anzeigen, ohne Skripte darin auszuführen. Nicht für PDF: In einem
        // sandbox-Dokument verweigert Chrome seinen PDF-Viewer, die Vorschau bliebe leer.
        ...(file.kind === "xml"
          ? { "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'" }
          : {}),
      });
    },
  );

  // --- Webhooks ---
  api.openapi(
    createRoute({
      method: "get",
      path: "/webhooks",
      tags: ["Weitergabe"],
      summary: "Webhook-Ziele auflisten, mit Platzhaltern",
      responses: {
        200: json(
          z.object({ data: z.array(Webhook), placeholders: z.record(z.string(), z.string()) }),
        ),
      },
    }),
    async (c) => c.json({ data: await service.listWebhooks(), placeholders }, 200),
  );
  api.openapi(
    createRoute({
      method: "post",
      path: "/webhooks",
      tags: ["Weitergabe"],
      summary: "Webhook-Ziel anlegen",
      request: body(WebhookCreate),
      responses: { 201: json(Webhook, "Angelegt"), ...errors },
    }),
    async (c) => c.json(await service.createWebhook(c.req.valid("json")), 201),
  );
  api.openapi(
    createRoute({
      method: "patch",
      path: "/webhooks/{id}",
      tags: ["Weitergabe"],
      summary: "Webhook-Ziel ändern (leere Header-Werte bleiben unverändert)",
      request: { params: idParam, ...body(WebhookUpdate) },
      responses: { 200: json(Webhook), ...errors },
    }),
    async (c) =>
      c.json(await service.updateWebhook(c.req.valid("param").id, c.req.valid("json")), 200),
  );
  api.openapi(
    createRoute({
      method: "delete",
      path: "/webhooks/{id}",
      tags: ["Weitergabe"],
      summary: "Webhook-Ziel löschen",
      request: { params: idParam },
      responses: { 204: { description: "Gelöscht" }, ...errors },
    }),
    (c) => {
      service.deleteWebhook(c.req.valid("param").id);
      return c.body(null, 204);
    },
  );
  api.openapi(
    createRoute({
      method: "post",
      path: "/webhooks/{id}/send-existing",
      tags: ["Weitergabe"],
      summary: "Alle schon abgeholten Rechnungen an dieses Ziel schicken",
      request: { params: idParam },
      responses: { 202: json(z.object({ queued: z.number().int() }), "Eingereiht"), ...errors },
    }),
    (c) => c.json(service.sendExisting(c.req.valid("param").id), 202),
  );
  api.openapi(
    createRoute({
      method: "get",
      path: "/deliveries",
      tags: ["Weitergabe"],
      summary: "Zustellungen auflisten",
      request: {
        query: z.object({
          webhookId: z.string().optional(),
          invoiceId: z.string().optional(),
          status: z.enum(["pending", "sent", "failed"]).optional(),
          limit: z.coerce.number().int().min(1).max(500).optional(),
        }),
      },
      responses: { 200: json(z.object({ data: z.array(DeliveryListItem) })) },
    }),
    (c) => c.json({ data: service.listDeliveries(c.req.valid("query")) }, 200),
  );
  api.openapi(
    createRoute({
      method: "post",
      path: "/deliveries/{id}/retry",
      tags: ["Weitergabe"],
      summary: "Zustellung sofort erneut versuchen",
      request: { params: idParam },
      responses: { 200: json(DeliveryListItem), ...errors },
    }),
    async (c) => c.json(await service.retryDelivery(c.req.valid("param").id), 200),
  );

  // --- Einstellungen ---
  const MailSettings = z
    .object({
      host: z.string(),
      port: z.number().int(),
      user: z.string(),
      folder: z.string(),
      hasPassword: z.boolean(),
    })
    .openapi("MailSettings");
  api.openapi(
    createRoute({
      method: "get",
      path: "/settings/mail",
      tags: ["Einstellungen"],
      summary: "Postfach für Einmalcodes (ohne Passwort) und Vorlagen bekannter Anbieter",
      responses: {
        200: json(
          z.object({
            data: MailSettings.nullable(),
            presets: z.record(z.string(), z.object({ host: z.string(), port: z.number().int() })),
          }),
        ),
      },
    }),
    async (c) => c.json({ data: await service.getMailSettings(), presets: mailPresets }, 200),
  );
  api.openapi(
    createRoute({
      method: "put",
      path: "/settings/mail",
      tags: ["Einstellungen"],
      summary: "Postfach speichern (leeres Passwort behält das gespeicherte)",
      request: body(
        z
          .object({
            host: z.string().min(1).max(253),
            port: z.number().int().min(1).max(65535),
            user: z.string().min(1).max(320),
            password: z.string().max(1000).optional(),
            folder: z.string().max(200).optional(),
          })
          .strict()
          .openapi("MailSettingsInput"),
      ),
      responses: { 200: json(MailSettings), ...errors },
    }),
    async (c) => c.json((await service.saveMailSettings(c.req.valid("json")))!, 200),
  );
  api.openapi(
    createRoute({
      method: "delete",
      path: "/settings/mail",
      tags: ["Einstellungen"],
      summary: "Postfach entfernen",
      responses: { 204: { description: "Entfernt" } },
    }),
    (c) => {
      service.deleteMailSettings();
      return c.body(null, 204);
    },
  );
  api.openapi(
    createRoute({
      method: "post",
      path: "/settings/mail/test",
      tags: ["Einstellungen"],
      summary: "Am Postfach anmelden und den Ordner öffnen",
      responses: { 200: json(z.object({ messages: z.number().int() })), ...errors },
    }),
    async (c) => c.json(await service.testMail(), 200),
  );

  api.doc31("/openapi.json", {
    openapi: "3.1.0",
    info: {
      title: "Abgeholt",
      version: "1",
      description: "Rechnungen aus Online-Portalen abholen und per Datei-Webhook weitergeben",
    },
  });

  return api;
}

/**
 * Nur Aufrufe an localhost/127.0.0.1 und, wenn der Browser einen Origin schickt, nur von der
 * eigenen Seite: schützt vor DNS-Rebinding und vor fremden Webseiten (CSRF).
 */
export function localGuard(allowedHosts: string[]): MiddlewareHandler {
  return async (c: Context, next) => {
    const host = (c.req.header("host") ?? "").replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
    if (!allowedHosts.includes(host)) {
      return c.json({ error: { code: "forbidden", message: "Host nicht erlaubt" } }, 403);
    }
    const origin = c.req.header("origin");
    if (origin && origin !== "null") {
      let originHost = "";
      try {
        originHost = new URL(origin).hostname.replace(/^\[|\]$/g, "");
      } catch {}
      if (!allowedHosts.includes(originHost)) {
        return c.json({ error: { code: "forbidden", message: "Origin nicht erlaubt" } }, 403);
      }
    } else if (origin === "null" && c.req.method !== "GET") {
      return c.json({ error: { code: "forbidden", message: "Origin nicht erlaubt" } }, 403);
    }
    await next();
  };
}
