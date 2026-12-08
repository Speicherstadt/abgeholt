/**
 * Platzhalter in URL, Headern und Parametern des Datei-Webhooks: {{recipe}}, {{invoice_id}} …
 * Leerzeichen in den Klammern sind erlaubt ({{ recipe }}).
 */
export const placeholders = {
  recipe: "Rezept-ID, z. B. amazon-de",
  recipe_name: "Name des Rezepts, z. B. Amazon.de",
  account: "Name des Kontos",
  invoice_id: "Rechnungs-ID im Portal",
  date: "Rechnungsdatum JJJJ-MM-TT",
  title: "Titel der Rechnung (leer, wenn das Portal keinen nennt)",
  filename: "Dateiname der Rechnung mit Endung",
} as const;

export type PlaceholderValues = Record<keyof typeof placeholders, string>;

const pattern = /\{\{\s*([a-z_]+)\s*\}\}/g;

/** Unbekannte Platzhalter im Text, für die Prüfung beim Speichern. */
export function unknownPlaceholders(text: string): string[] {
  return [...text.matchAll(pattern)]
    .map((m) => m[1] ?? "")
    .filter((name) => !Object.hasOwn(placeholders, name));
}

export function render(
  text: string,
  values: PlaceholderValues,
  encode: (value: string) => string = (v) => v,
): string {
  return text.replace(pattern, (whole, name: string) =>
    Object.hasOwn(values, name) ? encode(values[name as keyof PlaceholderValues]) : whole,
  );
}
