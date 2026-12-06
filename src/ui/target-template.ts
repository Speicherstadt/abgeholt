/**
 * Aus einer Ziel-Vorlage (targets/<id>/target.json, GET /target-templates) ein normales Ziel machen: Die Felder der
 * Vorlage ({{address}}, {{token}} …) werden einmal eingesetzt, die Platzhalter der Rechnung ({{recipe}} …) bleiben.
 * Ohne Imports außer Typen, damit Dialog, Vorschau der Adresse und Tests dasselbe rechnen.
 */
import type { Service } from "../server/service.ts";

export type TargetTemplate = ReturnType<Service["listTargetTemplates"]>[number];
export type TemplateField = TargetTemplate["fields"][number];

const PLACEHOLDER = /\{\{\s*([a-z0-9_]+)\s*\}\}/g;

/** Eingabe eines Felds bereinigt: ohne Leerraum am Rand, eine Adresse ohne / am Ende */
const cleanValue = (field: TemplateField, value: string) => {
  const trimmed = value.trim();
  return field.type === "url" ? trimmed.replace(/\/+$/, "") : trimmed;
};

/** Setzt die Felder der Vorlage in einen Text ein; ein Wert wird nicht noch einmal ersetzt */
const fill = (text: string, values: Record<string, string>) =>
  text.replace(PLACEHOLDER, (whole, name: string) =>
    Object.hasOwn(values, name) ? (values[name] ?? whole) : whole,
  );

const fillMap = (map: Record<string, string> | undefined, values: Record<string, string>) =>
  Object.fromEntries(Object.entries(map ?? {}).map(([k, v]) => [k, fill(v, values)]));

const own = (values: Record<string, string>, name: string) =>
  Object.hasOwn(values, name) ? (values[name] ?? "") : "";

const cleaned = (template: TargetTemplate, values: Record<string, string>) =>
  Object.fromEntries(template.fields.map((f) => [f.name, cleanValue(f, own(values, f.name))]));

/**
 * Die fertige Adresse, an die Rechnungen und Token gehen: für die Vorschau im Dialog vor dem Speichern. Ein noch
 * leeres Feld bleibt als {{feld}} stehen, damit die Vorschau nicht wie ein Pfad ohne Host aussieht.
 */
export const templateUrl = (template: TargetTemplate, values: Record<string, string>) =>
  fill(
    template.webhook.url,
    Object.fromEntries(Object.entries(cleaned(template, values)).filter(([, v]) => v !== "")),
  );

/** Der Körper für POST /webhooks: ein normales Ziel, das nur noch weiß, aus welcher Vorlage es kam */
export const targetFromTemplate = (template: TargetTemplate, values: Record<string, string>) => {
  const v = cleaned(template, values);
  return {
    name: template.name,
    template: template.id,
    url: fill(template.webhook.url, v),
    fileField: template.webhook.fileField,
    headers: fillMap(template.webhook.headers, v),
    params: fillMap(template.webhook.params, v),
    enabled: true,
  };
};

/**
 * Felder, die noch nicht passen: leer, mit spitzen Klammern wie aus einer Anleitung kopiert („<token>“) oder bei einer
 * Adresse kein http(s).
 */
export const invalidFields = (template: TargetTemplate, values: Record<string, string>) =>
  template.fields.filter((f) => {
    const value = cleanValue(f, own(values, f.name));
    if (!value || /<[^>]*>/.test(value)) return true;
    if (f.type !== "url") return false;
    try {
      return !["http:", "https:"].includes(new URL(value).protocol);
    } catch {
      return true;
    }
  });

/** Ausgedachte Eingaben für Demo und Screenshots: die Beispieladresse der Vorlage, sonst „beispiel“ */
export const exampleValues = (template: TargetTemplate) =>
  Object.fromEntries(
    template.fields.map((f) => [
      f.name,
      f.type === "url" ? (f.example ?? "https://example.org") : "beispiel",
    ]),
  );
