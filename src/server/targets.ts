/**
 * Ziel-Vorlagen: ein Ordner je Vorlage unter targets/<name>/ mit target.json (reines JSON, kein Code) und README.md
 * (wo man das Token bekommt, „Zuletzt geprüft“). Keine zentrale Liste; beim Start wird jede Datei geprüft, eine
 * fehlerhafte Vorlage mit Meldung übergangen. Aus einer Vorlage entsteht in der Oberfläche ein normales Ziel; am Ziel
 * steht nur, aus welcher Vorlage es kam.
 */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { placeholders } from "./webhook/template.ts";

const text = z.object({ de: z.string().min(1), en: z.string().min(1) }).strict();
const stringMap = z.record(z.string().min(1), z.string());

const fieldSchema = z
  .object({
    name: z.string().regex(/^[a-z][a-z0-9_]*$/, "nur Kleinbuchstaben, Ziffern und _"),
    type: z.enum(["url", "secret", "text"]),
    label: text,
    hint: text.optional(),
    example: z.string().optional(),
  })
  .strict();

const templateSchema = z
  .object({
    name: z.string().min(1),
    /** Heute nur der Datei-Webhook; später auch E-Mail */
    kind: z.literal("webhook"),
    description: text,
    fields: z.array(fieldSchema).min(1),
    webhook: z
      .object({
        url: z.string().min(1),
        headers: stringMap.optional(),
        fileField: z.string().min(1),
        params: stringMap.optional(),
      })
      .strict(),
  })
  .strict();

export type TargetTemplate = z.infer<typeof templateSchema> & {
  /** Kennung aus dem Ordnernamen */
  id: string;
  readme: string | null;
};

export interface TargetTemplateError {
  id: string;
  message: string;
}

const PLACEHOLDER = /\{\{\s*([a-z0-9_]+)\s*\}\}/g;
const names = (value: string) => [...value.matchAll(PLACEHOLDER)].map((m) => m[1] ?? "");

/** Entfernt wie der WHATWG-URL-Parser führende/nachgestellte C0-/Leerzeichen sowie Tab, CR und LF. */
function stripUrlNoise(value: string) {
  let start = 0;
  let end = value.length;
  while (start < end && value.charCodeAt(start) <= 0x20) start++;
  while (end > start && value.charCodeAt(end - 1) <= 0x20) end--;
  return value.slice(start, end).replace(/[\t\n\r]/g, "");
}

/**
 * Prüft die Webhook-Adresse einer Vorlage: http(s), keine Zugangsdaten (@) zum Vortäuschen des Hosts und kein
 * Platzhalter der Rechnung im Host (sonst könnte ein Portal Token und Rechnung umlenken).
 */
function checkUrl(url: string, fields: Map<string, z.infer<typeof fieldSchema>>) {
  const sample = (invoiceValue: string) =>
    url.replace(PLACEHOLDER, (_, name: string) => {
      if (fields.get(name)?.type === "url") return "https://example.org";
      return Object.hasOwn(placeholders, name) ? invoiceValue : "x";
    });
  const sampleA = sample("a");
  const sampleB = sample("b");
  let parsedA: URL;
  let parsedB: URL;
  try {
    parsedA = new URL(sampleA);
    parsedB = new URL(sampleB);
  } catch {
    throw new Error("Adresse des Webhooks ist ungültig");
  }
  if (parsedA.protocol !== "https:" && parsedA.protocol !== "http:")
    throw new Error("Adresse des Webhooks muss mit http:// oder https:// beginnen");
  const normalized = stripUrlNoise(sampleA);
  const authority =
    normalized
      .slice(parsedA.protocol.length)
      .replace(/^[/\\]+/, "")
      .split(/[/?#\\]/)[0] ?? "";
  if (parsedA.username || parsedA.password || authority.includes("@"))
    throw new Error("Adresse des Webhooks darf keine Zugangsdaten (@) enthalten");
  if (parsedA.origin !== parsedB.origin)
    throw new Error("Host der Webhook-Adresse darf keinen Platzhalter der Rechnung enthalten");
}

/**
 * Regeln über das Schema hinaus: Ein Feld heißt nicht wie ein Platzhalter der Rechnung und kommt im Webhook vor;
 * jeder Platzhalter im Webhook ist ein Feld oder ein Platzhalter der Rechnung; ein Geheimnis steht nur in einem
 * Header (nie in der Adresse, die im Protokoll und in der Oberfläche erscheint); die Adresse ist http(s), ohne
 * Userinfo (@) und ohne Rechnungs-Platzhalter im Host.
 */
function checkRules(t: z.infer<typeof templateSchema>) {
  const fields = new Map(t.fields.map((f) => [f.name, f]));
  if (fields.size !== t.fields.length) throw new Error("Feldnamen doppelt");
  for (const name of fields.keys()) {
    if (Object.hasOwn(placeholders, name))
      throw new Error(`Feld „${name}“ heißt wie ein Platzhalter der Rechnung`);
  }
  const { url, headers = {}, params = {} } = t.webhook;
  const parts = { url: [url], headers: Object.values(headers), params: Object.values(params) };
  const used = new Set(Object.values(parts).flat().flatMap(names));
  for (const name of used) {
    if (!fields.has(name) && !Object.hasOwn(placeholders, name))
      throw new Error(`Unbekannter Platzhalter {{${name}}}`);
  }
  for (const f of t.fields) {
    if (!used.has(f.name)) throw new Error(`Feld „${f.name}“ kommt im Webhook nicht vor`);
    const outsideHeaders = [...parts.url, ...parts.params].flatMap(names);
    if (f.type === "secret" && outsideHeaders.includes(f.name))
      throw new Error(`Geheimnis „${f.name}“ darf nur in einem Header stehen`);
  }
  checkUrl(url, fields);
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
