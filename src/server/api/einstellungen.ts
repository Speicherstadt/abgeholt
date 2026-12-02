/** REST: Einstellungen. Teil von createApi (../api.ts). */
import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import { mailPresets } from "../mail.ts";
import type { Service } from "../service.ts";
import { body, errors, json } from "./schemas.ts";

const MailSettings = z
  .object({
    host: z.string(),
    port: z.number().int(),
    user: z.string(),
    folder: z.string(),
    hasPassword: z.boolean(),
  })
  .openapi("MailSettings");

const getSettingsMail = createRoute({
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
});

const putSettingsMail = createRoute({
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
});

const deleteSettingsMail = createRoute({
  method: "delete",
  path: "/settings/mail",
  tags: ["Einstellungen"],
  summary: "Postfach entfernen",
  responses: { 204: { description: "Entfernt" } },
});

const postSettingsMailTest = createRoute({
  method: "post",
  path: "/settings/mail/test",
  tags: ["Einstellungen"],
  summary: "Am Postfach anmelden und den Ordner öffnen",
  responses: { 200: json(z.object({ messages: z.number().int() })), ...errors },
});

const Schedule = z
  .object({
    aktiv: z.boolean(),
    uhrzeit: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "HH:MM"),
    zuletzt: z.string().nullable(),
  })
  .openapi("Schedule");

const getSettingsSchedule = createRoute({
  method: "get",
  path: "/settings/schedule",
  tags: ["Einstellungen"],
  summary: "Automatisch abrufen: an oder aus, Uhrzeit, letzter automatischer Abruf",
  responses: { 200: json(Schedule) },
});

const putSettingsSchedule = createRoute({
  method: "put",
  path: "/settings/schedule",
  tags: ["Einstellungen"],
  summary: "Automatisch abrufen einstellen (täglich zur Uhrzeit alle Konten)",
  request: body(Schedule.pick({ aktiv: true, uhrzeit: true }).strict().openapi("ScheduleInput")),
  responses: { 200: json(Schedule), ...errors },
});

const WindowSettings = z
  .object({
    oeffnen: z.enum(["app", "browser"]),
    browser: z.string().nullable(),
    lokal: z.boolean(),
  })
  .openapi("WindowSettings");

const getSettingsWindow = createRoute({
  method: "get",
  path: "/settings/window",
  tags: ["Einstellungen"],
  summary: "Wie sich die Oberfläche öffnet: eigenes Fenster (App-Modus) oder Tab im Browser",
  responses: { 200: json(WindowSettings) },
});

const putSettingsWindow = createRoute({
  method: "put",
  path: "/settings/window",
  tags: ["Einstellungen"],
  summary: "Öffnen als Fenster oder im Browser einstellen",
  request: body(
    z
      .object({ oeffnen: z.enum(["app", "browser"]) })
      .strict()
      .openapi("WindowSettingsInput"),
  ),
  responses: { 200: json(WindowSettings), ...errors },
});

export function registerEinstellungen(api: OpenAPIHono, service: Service) {
  api.openapi(getSettingsMail, async (c) =>
    c.json({ data: await service.getMailSettings(), presets: mailPresets }, 200),
  );
  api.openapi(putSettingsMail, async (c) =>
    c.json((await service.saveMailSettings(c.req.valid("json")))!, 200),
  );
  api.openapi(deleteSettingsMail, (c) => {
    service.deleteMailSettings();
    return c.body(null, 204);
  });
  api.openapi(postSettingsMailTest, async (c) => c.json(await service.testMail(), 200));
  api.openapi(getSettingsWindow, async (c) => c.json(await service.getWindowSettings(), 200));
  api.openapi(putSettingsWindow, async (c) =>
    c.json(await service.saveWindowSettings(c.req.valid("json")), 200),
  );
  api.openapi(getSettingsSchedule, async (c) => c.json(await service.getSchedule(), 200));
  api.openapi(putSettingsSchedule, async (c) =>
    c.json(await service.saveSchedule(c.req.valid("json")), 200),
  );
}
