/**
 * Konten je Ziel in der Demo (#64), wie service/target-accounts.ts: „all“ oder eine Liste, Haken eines einzelnen
 * Kontos, vor dem Verwerfen offener Zustellungen ein Fehler mit Anzahl wie das 409 des Servers, und das Verwerfen
 * beim Löschen eines Kontos.
 */
import type { DemoState } from "./data.ts";
import { type Body, DemoError } from "./route.ts";

type Selection = "all" | string[];

/** Auswahl aus einem Aufruf; unbekannte Konten wie der Server ablehnen */
export function selectionFrom(state: DemoState, value: unknown): Selection | undefined {
  if (value === undefined) return undefined;
  if (value === "all") return "all";
  const ids = value as string[];
  const duplicate = ids.find((id, i) => ids.indexOf(id) !== i);
  if (duplicate) throw new DemoError(`Konto doppelt angegeben: ${duplicate}`);
  const unknown = ids.find((id) => !state.accounts.some((a) => a.id === id));
  if (unknown) throw new DemoError(`Unbekanntes Konto: ${unknown}`);
  return [...ids].sort();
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

/** Konto einer Rechnung der Demo, null ohne Konto */
const accountOf = (state: DemoState, invoiceId: string) =>
  state.invoices.find((i) => i.id === invoiceId)?.accountId ?? null;

/**
 * Offene Zustellungen, die genau diese Änderung wegnimmt (wie openRemoved auf dem Server): aus „all“ alle, deren
 * Rechnung die neue Auswahl nicht bekommt, auch ohne Konto; aus einer Liste nur die der abgewählten Konten. Ohne
 * Bestätigung ein Fehler mit Anzahl. Vor dem Speichern der neuen Auswahl rufen: die alte steht noch am Ziel.
 */
export function discardOutside(
  state: DemoState,
  webhookId: string,
  next: Selection,
  confirmed: boolean,
) {
  if (next === "all") return;
  const previous = state.webhooks.find((w) => w.id === webhookId)?.accounts ?? [];
  const removed = state.deliveries.filter((d) => {
    if (d.webhookId !== webhookId || d.status === "sent") return false;
    const accountId = accountOf(state, d.invoiceId);
    if (previous === "all") return accountId === null || !next.includes(accountId);
    return accountId !== null && previous.includes(accountId) && !next.includes(accountId);
  });
  if (removed.length > 0 && !confirmed) {
    const count = removed.length;
    const withoutAccount = removed.filter((d) => accountOf(state, d.invoiceId) === null).length;
    throw Object.assign(new DemoError(`${count} wartende oder gescheiterte Zustellungen`), {
      messageCode: "target_discards_open_deliveries",
      params: { count, withoutAccount },
    });
  }
  state.deliveries = state.deliveries.filter((d) => !removed.includes(d));
}

/** Ein Konto wird gelöscht: seine offenen Zustellungen an Ziele ohne „all“ fallen weg (wie auf dem Server) */
export function discardForDeletedAccount(state: DemoState, accountId: string) {
  const selective = new Set(state.webhooks.filter((w) => w.accounts !== "all").map((w) => w.id));
  state.deliveries = state.deliveries.filter(
    (d) =>
      d.status === "sent" ||
      !selective.has(d.webhookId) ||
      accountOf(state, d.invoiceId) !== accountId,
  );
}

/** Bekommt das Ziel Rechnungen dieses Kontos? */
export const receivesAccount = (selection: Selection, accountId: string | null) =>
  selection === "all" || (accountId !== null && selection.includes(accountId));
