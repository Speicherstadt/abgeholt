/**
 * Ziel-Vorlagen: ein Ordner je Vorlage unter targets/<name>/ mit target.json (reines JSON, kein Code) und README.md
 * (wo man das Token bekommt, „Zuletzt geprüft“). Keine zentrale Liste; beim Start wird jede Datei geprüft, eine
 * fehlerhafte Vorlage mit Meldung übergangen. Aus einer Vorlage entsteht in der Oberfläche ein normales Ziel; am Ziel
 * steht nur, aus welcher Vorlage es kam.
 */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { isAddress } from "./smtp.ts";
import { isHeaderName } from "./webhook/header-name.ts";
import { PLACEHOLDER, placeholders } from "./webhook/template.ts";
import { type WebhookUrlProblem, webhookUrlProblem } from "./webhook/url.ts";

const text = z.object({ de: z.string().min(1), en: z.string().min(1) }).strict();
const stringMap = z.record(z.string().min(1), z.string());

const fieldSchema = z
  .object({
    name: z.string().regex(/^[a-z][a-z0-9_]*$/, "nur Kleinbuchstaben, Ziffern und _"),
    type: z.enum(["url", "secret", "text", "email"]),
    label: text,
    hint: text.optional(),
    example: z.string().optional(),
  })
  .strict();

const common = { name: z.string().min(1), description: text, fields: z.array(fieldSchema).min(1) };
const filled = z.string().regex(/\S/, "darf nicht leer sein");
/** Längen von Betreff und Text, für E-Mail-Ziele (api/schemas.ts) und E-Mail-Vorlagen */
export const EMAIL_MAX = { subject: 500, text: 5000 };

/** Je Art ein eigener Block; `kind` entscheidet, welcher gilt */
const templateSchema = z.discriminatedUnion("kind", [
  z
    .object({
      ...common,
      kind: z.literal("webhook"),
      webhook: z
        .object({
          url: z.string().min(1),
          headers: stringMap.optional(),
          fileField: z.string().min(1),
          params: stringMap.optional(),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      ...common,
      kind: z.literal("email"),
      email: z
        .object({
          to: filled,
          subject: filled.max(EMAIL_MAX.subject).optional(),
          text: z.string().max(EMAIL_MAX.text).optional(),
          from: filled.optional(),
        })
        .strict(),
    })
    .strict(),
]);

type Template = z.infer<typeof templateSchema>;
type WebhookBlock = Extract<Template, { kind: "webhook" }>["webhook"];
type EmailBlock = Extract<Template, { kind: "email" }>["email"];
type Fields = Map<string, z.infer<typeof fieldSchema>>;

export type TargetTemplate = Template & {
  /** Kennung aus dem Ordnernamen */
  id: string;
  readme: string | null;
};

export interface TargetTemplateError {
  id: string;
  message: string;
}

const names = (value: string) => [...value.matchAll(PLACEHOLDER)].map((m) => m[1] ?? "");

const urlMessages: Record<WebhookUrlProblem, string> = {
  webhook_url_invalid: "Adresse des Webhooks ist ungültig",
  webhook_url_protocol: "Adresse des Webhooks muss mit http:// oder https:// beginnen",
  webhook_url_userinfo: "Adresse des Webhooks darf keine Zugangsdaten (@) enthalten",
  webhook_url_placeholder_host:
    "Host der Webhook-Adresse darf keinen Platzhalter der Rechnung enthalten",
};

/** Probeadresse, als die ein Feld vom Typ E-Mail beim Prüfen zählt */
const MAIL_EXAMPLE = "beispiel@example.org";

/**
 * Prüft die Webhook-Adresse einer Vorlage; ein Feld vom Typ Adresse zählt als https://example.org, eines vom Typ
 * E-Mail als Probeadresse, damit ihr @ vor dem Host schon beim Laden auffällt.
 */
function checkUrl(url: string, fields: Fields) {
  const examples = { url: "https://example.org", email: MAIL_EXAMPLE };
  const problem = webhookUrlProblem(url, (name) => {
    const type = fields.get(name)?.type;
    return type === "url" || type === "email" ? examples[type] : undefined;
  });
  if (problem) throw new Error(urlMessages[problem]);
}

/** Jeder Platzhalter ist ein Feld oder ein Platzhalter der Rechnung, und jedes Feld kommt vor. */
function checkPlaceholders(texts: string[], fields: Fields, where: string) {
  const used = new Set(texts.flatMap(names));
  for (const name of used) {
    if (!fields.has(name) && !Object.hasOwn(placeholders, name))
      throw new Error(`Unbekannter Platzhalter {{${name}}}`);
  }
  for (const name of fields.keys()) {
    if (!used.has(name)) throw new Error(`Feld „${name}“ kommt ${where} nicht vor`);
  }
}

/**
 * Webhook: Ein Geheimnis steht nur in einem Header (nie in der Adresse, die im Protokoll und in der Oberfläche
 * erscheint); die Adresse ist http(s), ohne Userinfo (@) und ohne Rechnungs-Platzhalter im Host.
 */
function checkWebhook({ url, headers = {}, params = {} }: WebhookBlock, fields: Fields) {
  const outsideHeaders = [url, ...Object.values(params)];
  checkPlaceholders([...outsideHeaders, ...Object.values(headers)], fields, "im Webhook");
  for (const name of outsideHeaders.flatMap(names)) {
    if (fields.get(name)?.type === "secret")
      throw new Error(`Geheimnis „${name}“ darf nur in einem Header stehen`);
  }
  const badHeader = Object.keys(headers).find((name) => !isHeaderName(name));
  if (badHeader !== undefined) throw new Error(`Header-Name „${badHeader}“ ist ungültig`);
  checkUrl(url, fields);
}

/** Empfänger und Absender kommen nur aus Vorlage und Eingabe, nie aus dem Portal, und ergeben eine Adresse. */
function checkAddress(address: string, fields: Fields, label: string) {
  if (names(address).some((name) => Object.hasOwn(placeholders, name)))
    throw new Error(`${label} darf keinen Platzhalter der Rechnung enthalten`);
  // Ein Feld vom Typ E-Mail zählt als ganze Adresse, jedes andere als ein Wort darin
  const example = address.replace(PLACEHOLDER, (_, name: string) =>
    fields.get(name)?.type === "email" ? MAIL_EXAMPLE : "beispiel",
  );
  if (!isAddress(example)) throw new Error(`${label} ist keine E-Mail-Adresse`);
}

/** E-Mail: Alles steht sichtbar in der Mail, also gibt es keine Geheimnisse. */
function checkEmail({ to, subject, text, from }: EmailBlock, fields: Fields) {
  const secret = [...fields.values()].find((f) => f.type === "secret");
  if (secret) throw new Error(`Geheimnis „${secret.name}“ gehört nicht in eine E-Mail-Vorlage`);
  const texts = [to, subject, text, from].filter((t) => t !== undefined);
  checkPlaceholders(texts, fields, "in der E-Mail");
  checkAddress(to, fields, "Empfänger");
  if (from !== undefined) checkAddress(from, fields, "Absender");
}

/**
 * Regeln über das Schema hinaus: Ein Feld heißt nicht wie ein Platzhalter der Rechnung; der Rest je Art.
 */
function checkRules(t: Template) {
  const fields = new Map(t.fields.map((f) => [f.name, f]));
  if (fields.size !== t.fields.length) throw new Error("Feldnamen doppelt");
  for (const name of fields.keys()) {
    if (Object.hasOwn(placeholders, name))
      throw new Error(`Feld „${name}“ heißt wie ein Platzhalter der Rechnung`);
  }
  if (t.kind === "webhook") checkWebhook(t.webhook, fields);
  else checkEmail(t.email, fields);
}

/** Prüft den Inhalt einer target.json; wirft mit einer lesbaren Meldung. */
export function parseTargetTemplate(
  id: string,
  json: string,
  readme: string | null,
): TargetTemplate {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id))
    throw new Error("Ordnername: nur Kleinbuchstaben, Ziffern und -");
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch (error) {
    throw new Error(`target.json ist kein JSON: ${error instanceof Error ? error.message : error}`);
  }
  const result = templateSchema.safeParse(raw);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new Error(`target.json: ${issue?.path.join(".") || "Wurzel"}: ${issue?.message}`);
  }
  checkRules(result.data);
  return { ...result.data, id, readme };
}

/** Schon gelesene Dateien (in der App eingebettet, scripts/app.ts) prüfen; fehlerhafte werden gemeldet. */
export function targetTemplatesFrom(files: { id: string; json: string; readme: string | null }[]) {
  const templates: TargetTemplate[] = [];
  const errors: TargetTemplateError[] = [];
  for (const file of files) {
    try {
      templates.push(parseTargetTemplate(file.id, file.json, file.readme));
    } catch (error) {
      errors.push({ id: file.id, message: error instanceof Error ? error.message : String(error) });
    }
  }
  templates.sort((a, b) => a.name.localeCompare(b.name, "de"));
  return { templates, errors };
}

/** Liest targets/<name>/target.json und README.md; ein Ordner ohne target.json ist ein Fehler. */
export async function loadTargetTemplates(dir: string) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const folders = entries
    .filter((e) => e.isDirectory() && !e.name.startsWith(".") && !e.name.startsWith("_"))
    .map((e) => e.name)
    .sort();
  const files: { id: string; json: string; readme: string | null }[] = [];
  const errors: TargetTemplateError[] = [];
  for (const id of folders) {
    const json = await readFile(join(dir, id, "target.json"), "utf8").catch(() => null);
    if (json === null) {
      errors.push({ id, message: "target.json fehlt" });
      continue;
    }
    const readme = await readFile(join(dir, id, "README.md"), "utf8").catch(() => null);
    files.push({ id, json, readme });
  }
  const loaded = targetTemplatesFrom(files);
  return { templates: loaded.templates, errors: [...errors, ...loaded.errors] };
}
