/**
 * Konten je Ziel in der Demo (#64), wie service/target-accounts.ts: „all“ oder eine Liste, Haken eines einzelnen
 * Kontos, und vor dem Verwerfen offener Zustellungen ein Fehler mit Anzahl wie das 409 des Servers.
 */
import type { DemoState } from "./data.ts";
import { type Body, DemoError } from "./route.ts";

type Selection = "all" | string[];

/** Auswahl aus einem Aufruf; unbekannte Konten wie der Server ablehnen */
export function selectionFrom(state: DemoState, value: unknown): Selection | undefined {
  if (value === undefined) return undefined;
  if (value === "all") return "all";
  const ids = value as string[];
  const unknown = ids.find((id) => !state.accounts.some((a) => a.id === id));
  if (unknown) throw new DemoError(`Unbekanntes Konto: ${unknown}`);
  return [...new Set(ids)].sort();
}

/** Nach dem Haken eines Kontos; alle einzeln angehakt wird wieder „all“ */
export function toggledSelection(state: DemoState, current: Selection, b: Body): Selection {
  const accountId = String(b.accountId);
  if (!state.accounts.some((a) => a.id === accountId))
    throw new DemoError(`Unbekanntes Konto: ${accountId}`);
  const all = current === "all" ? state.accounts.map((a) => a.id) : current;
  const rest = all.filter((id) => id !== accountId);
  if (b.selected !== true) return rest;
  return rest.length + 1 === state.accounts.length ? "all" : [...rest, accountId].sort();
}

/** Offene Zustellungen, die nach der neuen Auswahl wegfallen; ohne Bestätigung ein Fehler mit Anzahl */
export function discardOutside(
  state: DemoState,
  webhookId: string,
  next: Selection,
  confirmed: boolean,
) {
  if (next === "all") return;
  const outside = state.deliveries.filter((d) => {
    if (d.webhookId !== webhookId || d.status === "sent") return false;
    const accountId = state.invoices.find((i) => i.id === d.invoiceId)?.accountId ?? null;
    return accountId === null || !next.includes(accountId);
  });
  if (outside.length > 0 && !confirmed) {
    const count = outside.length;
    throw Object.assign(new DemoError(`${count} wartende oder gescheiterte Zustellungen`), {
      messageCode: "target_discards_open_deliveries",
      params: { count },
    });
  }
  state.deliveries = state.deliveries.filter((d) => !outside.includes(d));
}

/** Bekommt das Ziel Rechnungen dieses Kontos? */
export const receivesAccount = (selection: Selection, accountId: string | null) =>
  selection === "all" || (accountId !== null && selection.includes(accountId));
