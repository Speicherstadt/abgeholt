/**
 * #106: E-Mail-Vorlagen (kind "email"): sevDesk ergibt ein normales E-Mail-Ziel an die Autobox, kaputte Vorlagen werden
 * abgewiesen (je mit der gültigen als Gegenprobe), die REST-API listet beide Arten.
 */
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.ts";
import {
  loadTargetTemplates,
  parseTargetTemplate,
  targetTemplatesFrom,
} from "../src/server/targets.ts";
import {
  type EmailTemplate,
  emailFromTemplate,
  invalidFields,
  templateAddresses,
} from "../src/ui/target-template.ts";
import { testDir } from "./helpers.ts";

const targetsDir = join(import.meta.dirname, "../targets");
const defaults = { subject: "Rechnung {{invoice_id}}", text: "von {{recipe_name}}" };

/** Eine gültige E-Mail-Vorlage; die Fälle unten ändern je eine Stelle */
const valid = () => ({
  name: "Beispiel",
  kind: "email",
  description: { de: "Schickt jede Rechnung.", en: "Sends every invoice." },
  fields: [{ name: "sender", type: "email", label: { de: "Absender", en: "Sender" } }],
  email: { to: "beleg@example.org", from: "{{sender}}" } as Record<string, unknown>,
});
const parse = (value: unknown) => parseTargetTemplate("beispiel", JSON.stringify(value), null);
const withEmail = (email: Record<string, unknown>) => {
  const t = valid();
  return { ...t, email: { ...t.email, ...email } };
};
const withField = (name: string, type: string) => {
  const t = valid();
  return { ...t, fields: [...t.fields, { name, type, label: { de: "x", en: "x" } }] };
};

describe("Vorlage sevDesk", () => {
  let sevdesk: EmailTemplate;
  beforeAll(async () => {
    const { templates, errors } = await loadTargetTemplates(targetsDir);
    expect(errors).toEqual([]);
    const found = templates.find((t) => t.id === "sevdesk");
    if (found?.kind !== "email") throw new Error("E-Mail-Vorlage sevdesk fehlt");
    sevdesk = found;
  });

  it("fragt nur die registrierte Adresse ab und schickt von ihr an die Autobox", () => {
    expect(sevdesk.fields.map((f) => [f.name, f.type])).toEqual([["sender", "email"]]);
    expect(sevdesk.readme).toMatch(/Last checked: \d{4}-\d{2}-\d{2}/);
    const values = { sender: " buchhaltung@example.org " };
    expect(invalidFields(sevdesk, values)).toEqual([]);
    expect(invalidFields(sevdesk, { sender: " " })).toHaveLength(1);
    expect(templateAddresses(sevdesk, values)).toEqual({
      to: "autobox@sevdesk.email",
      from: "buchhaltung@example.org",
    });
    expect(templateAddresses(sevdesk, {}).from).toBe("{{sender}}");
    expect(emailFromTemplate(sevdesk, values, defaults)).toEqual({
      kind: "email",
      name: "sevDesk",
      template: "sevdesk",
      to: "autobox@sevdesk.email",
      subject: "Rechnung {{invoice_id}}",
      text: "von {{recipe_name}}",
      from: "buchhaltung@example.org",
      enabled: true,
    });
  });
});

describe("Regeln für E-Mail-Vorlagen", () => {
  it("die gültige Vorlage lädt (Gegenprobe zu allen Fällen unten)", () => {
    expect(() => parse(valid())).not.toThrow();
  });

  it("eigener Betreff und Text mit Platzhaltern gelten; ohne Absender bleibt der des Sendekontos", () => {
    const t = parse({
      ...valid(),
      fields: [{ name: "ref", type: "text", label: { de: "x", en: "x" } }],
      email: { to: "{{ref}}@example.org", subject: "{{ref}} {{date}}", text: "{{title}}" },
    });
    if (t.kind !== "email") throw new Error("keine E-Mail-Vorlage");
    expect(templateAddresses(t, { ref: "kunde" })).toEqual({ to: "kunde@example.org", from: null });
    expect(emailFromTemplate(t, { ref: "kunde" }, defaults)).toMatchObject({
      to: "kunde@example.org",
      subject: "kunde {{date}}",
      text: "{{title}}",
      from: "",
    });
  });

  it.each([
    ["Geheimnis", withField("token", "secret"), /Geheimnis „token“/],
    [
      "Rechnung im Empfänger",
      withEmail({ to: "{{account}}@example.org" }),
      /Empfänger darf keinen/,
    ],
    ["Rechnung im Absender", withEmail({ from: "{{sender}}{{date}}" }), /Absender darf keinen/],
    ["Empfänger keine Adresse", withEmail({ to: "beleg" }), /Empfänger ist keine/],
    ["Absender keine Adresse", withEmail({ from: "{{sender}}@example.org" }), /Absender ist keine/],
    ["unbekannter Platzhalter", withEmail({ subject: "{{Recipe}}" }), /Unbekannter Platzhalter/],
    ["unbenutztes Feld", withField("extra", "text"), /„extra“ kommt in der E-Mail nicht vor/],
    ["ohne Empfänger", withEmail({ to: undefined }), /email\.to/],
    ["leerer Betreff", withEmail({ subject: " " }), /email\.subject/],
    ["unbekannter Schlüssel", withEmail({ cc: "a@example.org" }), /target\.json/],
    ["Sprache fehlt", { ...valid(), description: { de: "nur deutsch" } }, /description/],
    [
      "Webhook-Block",
      { ...valid(), webhook: { url: "https://x.example", fileField: "f" } },
      /webhook/,
    ],
  ])("abgewiesen: %s", (_, template, message) => {
    expect(() => parse(template)).toThrow(message);
  });

  it("eine kaputte E-Mail-Vorlage wird übergangen, die anderen bleiben", () => {
    const file = (id: string, value: unknown) => ({
      id,
      json: JSON.stringify(value),
      readme: null,
    });
    const loaded = targetTemplatesFrom([
      file("gut", valid()),
      file("kaputt", withEmail({ to: "beleg" })),
    ]);
    expect(loaded.templates.map((t) => t.id)).toEqual(["gut"]);
    expect(loaded.errors).toEqual([
      { id: "kaputt", message: "Empfänger ist keine E-Mail-Adresse" },
    ]);
  });
});

describe("E-Mail-Vorlagen über die REST-API", () => {
  let app: Awaited<ReturnType<typeof createApp>>;
  let cleanup: () => Promise<void>;
  beforeAll(async () => {
    const t = await testDir("email-templates-api");
    cleanup = t.cleanup;
    app = await createApp({
      dataDir: t.dir,
      recipesDir: "recipes",
      targetsDir,
      deliveryIntervalMs: 0,
    });
  });
  afterAll(async () => {
    await app.close();
    await cleanup();
  });
  const call = async (method: string, path: string, body?: unknown) => {
    const response = await app.app.request(`http://localhost/api/v1${path}`, {
      method,
      headers: { host: "localhost", ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, json: await response.json() };
  };

  it("GET /target-templates und OpenAPI liefern beide Arten", async () => {
    const { json } = await call("GET", "/target-templates");
    expect(json.data.find((t: { id: string }) => t.id === "sevdesk")).toMatchObject({
      kind: "email",
      email: { to: "autobox@sevdesk.email", from: "{{sender}}" },
    });
    const spec = await call("GET", "/openapi.json");
    const schemas = Object.keys(spec.json.components.schemas);
    expect(schemas).toEqual(
      expect.arrayContaining(["TargetTemplate", "WebhookTargetTemplate", "EmailTargetTemplate"]),
    );
  });

  it("aus der Vorlage wird ein normales E-Mail-Ziel; eine falsche Adresse wird abgewiesen", async () => {
    const found = (await loadTargetTemplates(targetsDir)).templates.find((t) => t.id === "sevdesk");
    if (found?.kind !== "email") throw new Error("E-Mail-Vorlage sevdesk fehlt");
    const body = emailFromTemplate(found, { sender: "buchhaltung@example.org" }, defaults);
    const created = await call("POST", "/webhooks", body);
    expect(created.status).toBe(201);
    expect(created.json).toMatchObject({
      kind: "email",
      template: "sevdesk",
      to: "autobox@sevdesk.email",
      from: "buchhaltung@example.org",
    });
    const wrong = await call("POST", "/webhooks", { ...body, from: "ohne-punkt@example" });
    expect(wrong.status).toBe(400);
    expect(wrong.json.error.messageCode).toBe("email_from_invalid");
  });
});
