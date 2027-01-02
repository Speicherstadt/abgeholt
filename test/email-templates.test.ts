/**
 * #106: E-Mail-Vorlagen (kind "email"): sevDesk ergibt ein normales E-Mail-Ziel an die Autobox, kaputte Vorlagen werden
 * abgewiesen (je mit der gültigen als Gegenprobe), die REST-API listet beide Arten.
 */
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.ts";
import { isAddress } from "../src/server/smtp.ts";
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

  it("fragt nur die registrierte Adresse ab und schickt von ihr an die Autobox, sonst verwürfe sevDesk die Belege", () => {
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

describe("Vorlage DATEV", () => {
  let datev: EmailTemplate;
  beforeAll(async () => {
    const { templates, errors } = await loadTargetTemplates(targetsDir);
    expect(errors).toEqual([]);
    const found = templates.find((t) => t.id === "datev");
    if (found?.kind !== "email") throw new Error("E-Mail-Vorlage datev fehlt");
    datev = found;
  });

  it("fragt Zieladresse und berechtigten Absender ab und schickt vom Absender an die Zieladresse, sonst verwürfe DATEV die Mail", () => {
    expect(datev.fields.map((f) => [f.name, f.type])).toEqual([
      ["address", "email"],
      ["sender", "email"],
    ]);
    expect(datev.readme).toMatch(/Last checked: \d{4}-\d{2}-\d{2}/);
    const values = { address: " ziel@example.org ", sender: " absender@example.org " };
    expect(invalidFields(datev, values)).toEqual([]);
    expect(invalidFields(datev, { sender: " absender@example.org " })).toHaveLength(1);
    expect(invalidFields(datev, { address: " ziel@example.org " })).toHaveLength(1);
    expect(templateAddresses(datev, values)).toEqual({
      to: "ziel@example.org",
      from: "absender@example.org",
    });
    expect(emailFromTemplate(datev, values, defaults)).toEqual({
      kind: "email",
      name: "DATEV Upload Mail",
      template: "datev",
      to: "ziel@example.org",
      subject: "Rechnung {{invoice_id}}",
      text: "von {{recipe_name}}",
      from: "absender@example.org",
      enabled: true,
    });
  });
});

describe("Adresse in einem Feld vom Typ E-Mail", () => {
  it.each([
    ["eine einfache Adresse", "a@example.org"],
    ["Punkt, Plus und Unterdomäne", "a.b+c@sub.example.org"],
    ["eine Domäne ohne Punkt", "a@example"],
    ["ein Leerzeichen", "a example@example.org"],
    ["zwei @", "a@@example.org"],
    ["ein Komma vor dem @", "a,b@example.org"],
    ["ein Semikolon vor dem @", "a;b@example.org"],
    ["Anführungszeichen um den Namen", '"a"@example.org'],
    ["ein Anführungszeichen", 'a"b@example.org'],
    ["eine öffnende Spitzklammer", "a<b@example.org"],
    ["eine schließende Spitzklammer", "a>b@example.org"],
    ["ein Vollbreite-@", "a\uff20example.org"],
    ["einen Zeilentrenner U+2028", "a\u2028b@example.org"],
    ["ein geschütztes Leerzeichen U+00A0", "a\u00a0b@example.org"],
    ["ein ideografisches Leerzeichen U+3000", "a\u3000b@example.org"],
    ["ein Zeichen U+FEFF", "a\ufeffb@example.org"],
    ["ein Komma nach der Domäne", "a@example.org,b"],
    ["ein Semikolon nach der Domäne", "a@example.org;b"],
  ])(
    "Dialog und Server urteilen über %s gleich, sonst meldete der Dialog anderes als der Server",
    (_, value) => {
      const template = parse(valid()) as EmailTemplate;
      expect(invalidFields(template, { sender: value }).length === 0).toBe(isAddress(value));
    },
  );
});

describe("Regeln für E-Mail-Vorlagen", () => {
  it("die gültige Vorlage lädt, sonst bewiesen die Fälle unten nichts", () => {
    expect(() => parse(valid())).not.toThrow();
  });

  it("eigener Betreff und Text gelten und ohne Absender der des Zugangs, sonst überschriebe der Dialog die Vorlage", () => {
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
    ["stünde ein Geheimnis in der Mail", withField("token", "secret"), /Geheimnis „token“/],
    [
      "bestimmte das Portal den Empfänger",
      withEmail({ to: "{{account}}@example.org" }),
      /Empfänger darf keinen/,
    ],
    [
      "bestimmte das Portal den Absender",
      withEmail({ from: "{{sender}}{{date}}" }),
      /Absender darf keinen/,
    ],
    [
      "entstünde ein Ziel ohne gültigen Empfänger",
      withEmail({ to: "beleg" }),
      /Empfänger ist keine/,
    ],
    [
      "entstünde ein Ziel ohne gültigen Absender",
      withEmail({ from: "{{sender}}@example.org" }),
      /Absender ist keine/,
    ],
    [
      "ginge {{Recipe}} wörtlich in den Betreff",
      withEmail({ subject: "{{Recipe}}" }),
      /Unbekannter Platzhalter/,
    ],
    [
      "fragte der Dialog ein Feld ohne Wirkung ab",
      withField("extra", "text"),
      /„extra“ kommt in der E-Mail nicht vor/,
    ],
    ["entstünde ein Ziel ohne Empfänger", withEmail({ to: undefined }), /email\.to/],
    ["entstünde ein Ziel ohne Betreff", withEmail({ subject: " " }), /email\.subject/],
    ["fiele „cc“ still weg", withEmail({ cc: "a@example.org" }), /target\.json/],
    [
      "fehlte die Beschreibung auf Englisch",
      { ...valid(), description: { de: "nur deutsch" } },
      /description/,
    ],
    [
      "fiele der Webhook-Block still weg",
      { ...valid(), webhook: { url: "https://x.example", fileField: "f" } },
      /webhook/,
    ],
  ])("wird abgewiesen, sonst %s", (_, template, message) => {
    expect(() => parse(template)).toThrow(message);
  });

  it.each([
    ["subject", 500],
    ["text", 5000],
  ])(
    "eine Vorlage lädt mit %s bis %i Zeichen und nicht darüber, sonst lüde eine, aus der sich kein Ziel anlegen lässt",
    (key, max) => {
      expect(() => parse(withEmail({ [key]: "x".repeat(max) }))).not.toThrow();
      expect(() => parse(withEmail({ [key]: "x".repeat(max + 1) }))).toThrow(`email.${key}`);
    },
  );

  it("eine kaputte E-Mail-Vorlage wird übergangen, sonst fielen mit ihr alle Vorlagen weg", () => {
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

  it("GET /target-templates und OpenAPI liefern beide Arten, sonst fehlte sevDesk in Oberfläche und Beschreibung", async () => {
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

  it("aus der Vorlage wird ein normales E-Mail-Ziel mit geprüftem Absender, sonst scheiterte erst jede Zustellung", async () => {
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

  const target = (over: Record<string, string>) =>
    call("POST", "/webhooks", {
      kind: "email",
      name: "x",
      to: "a@example.org",
      subject: "s",
      template: "sevdesk",
      ...over,
    });

  it.each([
    ["Zeilenumbruch", "a@example.org\r\nBcc: b@example.test"],
    ["Komma", "a@example.org,b@example.test"],
    ["Semikolon", "a@example.org;b@example.test"],
    ["Anzeigename", "A <a@example.org>"],
    ["Spitzklammern", "<a@example.org>"],
    ["Vollbreite", "a\uff20example.org"],
  ])(
    "Empfänger und Absender mit %s werden abgewiesen, sonst stünde dort mehr oder anderes als eine reine Adresse",
    async (_, address) => {
      expect((await target({ to: address })).status).toBe(400);
      expect((await target({ from: address })).status).toBe(400);
    },
  );

  it("Leerraum am Rand wird nicht mitgespeichert, sonst stünde er in Empfänger und Absender der Mail", async () => {
    const created = await target({ to: "  a@example.org \n", from: "\tb@example.org " });
    expect(created.status).toBe(201);
    expect(created.json).toMatchObject({ to: "a@example.org", from: "b@example.org" });
  });
});

describe("Grenzen von Betreff und Text über die REST-API", () => {
  const template = parse({
    ...valid(),
    email: {
      to: "beleg@example.org",
      from: "{{sender}}",
      subject: "s".repeat(500),
      text: "t".repeat(5000),
    },
  }) as EmailTemplate;
  let app: Awaited<ReturnType<typeof createApp>>;
  let cleanup: () => Promise<void>;
  beforeAll(async () => {
    const t = await testDir("email-templates-max");
    cleanup = t.cleanup;
    app = await createApp({
      dataDir: t.dir,
      recipesDir: "recipes",
      targets: { templates: [template], errors: [] },
      deliveryIntervalMs: 0,
    });
  });
  afterAll(async () => {
    await app.close();
    await cleanup();
  });
  const post = async (over: Record<string, string>) => {
    const body = emailFromTemplate(template, { sender: "buchhaltung@example.org" }, defaults);
    const response = await app.app.request("http://localhost/api/v1/webhooks", {
      method: "POST",
      headers: { host: "localhost", "content-type": "application/json" },
      body: JSON.stringify({ ...body, ...over }),
    });
    return response.status;
  };

  it("das Ziel einer Vorlage mit 500 Zeichen Betreff und 5000 Zeichen Text nimmt die API an, sonst scheiterte jedes Anbinden", async () => {
    expect(await post({})).toBe(201);
  });

  it.each([
    ["subject", 501],
    ["text", 5001],
  ])(
    "%s mit %i Zeichen weist die API ab, sonst gälte für die Vorlage eine andere Grenze als für das Ziel",
    async (key, length) => {
      expect(await post({ [key]: "x".repeat(length) })).toBe(400);
    },
  );
});
