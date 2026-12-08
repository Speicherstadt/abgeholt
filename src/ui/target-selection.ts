/**
 * Die Klick-Regeln der Haken „Konten je Ziel“ (#64) ohne Oberfläche, damit Tests sie prüfen können. Die Auswahl
 * eines Ziels ist „all“ (alle Konten, auch künftige) oder eine Liste von Kennungen; der Haken oben je Ziel hat drei
 * Zustände: voll = alle, Strich = einige, leer = keins. So rechnet auch der Server (service/target-accounts.ts).
 */
import type { Webhook } from "./api.ts";

export type Selection = Webhook["accounts"];
export type Tri = "all" | "some" | "none";

export const triState = (s: Selection): Tri =>
  s === "all" ? "all" : s.length === 0 ? "none" : "some";

export const receives = (s: Selection, accountId: string) => s === "all" || s.includes(accountId);

/** Klick auf den Haken oben: voll → leer, Strich oder leer → voll */
export const afterAllClick = (s: Selection): Selection => (triState(s) === "all" ? [] : "all");

/**
 * Klick auf ein einzelnes Konto. Aus „alle“ abgewählt bleiben die übrigen ausgewählt (künftige nicht mehr); sind
 * danach alle einzeln angehakt, wird daraus wieder „alle“.
 */
export const afterAccountClick = (s: Selection, accountId: string, allIds: string[]): Selection => {
  const current = s === "all" ? allIds : s;
  const rest = current.filter((id) => id !== accountId);
  if (receives(s, accountId)) return rest;
  const next = [...rest, accountId];
  return next.length === allIds.length ? "all" : next;
};
