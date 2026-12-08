/**
 * Was ändert eine Anfrage an einem gespeicherten Ziel? Nur das wird geprüft: Ein Ziel, das vor einer strengeren Regel
 * gespeichert wurde (#104, #105), lässt sich weiter umbenennen und schalten, obwohl die Oberfläche Adresse,
 * Parameter, Betreff und Text unverändert mitschickt. Abgewiesen wird erst, wer sie ändert.
 */
import type { webhooks } from "../db/schema.ts";

type Fields = {
  url?: string;
  params?: Record<string, string>;
  subject?: string;
  text?: string;
};

/** Wie die Formulare einen Wert zurückschicken: ohne Leerraum am Rand, Zeilenenden als LF */
const asSent = (value: string) => value.replace(/\r\n?/g, "\n").trim();
/** Unverändert ist genau der gespeicherte Wert oder der, den ein Formular daraus macht */
const unchanged = (next: string, stored: string) => next === stored || next === asSent(stored);

/** Die Einträge, die keinem gespeicherten entsprechen, jeder für sich verglichen */
const changedEntries = (next: Record<string, string>, stored: Record<string, string>) => {
  const before = Object.entries(stored);
  return Object.fromEntries(
    Object.entries(next).filter(
      ([name, value]) => !before.some(([k, v]) => unchanged(name, k) && unchanged(value, v)),
    ),
  );
};

export function changedOnly<T extends Fields>(row: typeof webhooks.$inferSelect, fields: T): T {
  const next = { ...fields };
  if (next.url !== undefined && unchanged(next.url, row.url)) delete next.url;
  if (next.params !== undefined)
    next.params = changedEntries(next.params, JSON.parse(row.params) as Record<string, string>);
  if (next.subject !== undefined && unchanged(next.subject, row.emailSubject ?? ""))
    delete next.subject;
  if (next.text !== undefined && unchanged(next.text, row.emailText ?? "")) delete next.text;
  return next;
}
