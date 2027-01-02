/** Reihenfolge der Kontenliste: Konten, die auf dich warten, zuerst (wie der Punkt in der Navigation, `/overview`) */
import type { Account, Recipe } from "./api.ts";
import { needsSignIn } from "./pages/next-step.ts";

type Row = Pick<
  Account,
  "id" | "recipeId" | "heldInvoices" | "secretsUnreadable" | "sessionUnreadable"
> &
  Parameters<typeof needsSignIn>[0];

/** Wartet das Konto auf dich? Wie `overview` in src/server/service/overview.ts */
export const needsAttention = (a: Row, recipes: Recipe[]) =>
  Boolean(a.heldInvoices) ||
  a.secretsUnreadable ||
  a.sessionUnreadable ||
  a.lastRun?.status === "failed" ||
  a.lastRun?.status === "login_required" ||
  a.lastRun?.status === "waiting" ||
  needsSignIn(
    a,
    recipes.find((r) => r.id === a.recipeId),
  );

/**
 * Kennungen in der Reihenfolge der Liste. Sortiert wird einmal beim Öffnen der Seite; danach behält jede Zeile ihren
 * Platz (nichts springt, während ein Abruf läuft), neue Konten kommen ans Ende.
 */
export const accountOrder = (
  accounts: Row[],
  previous: string[] | undefined,
  recipes: Recipe[],
): string[] => {
  const waits = (a: Row) => needsAttention(a, recipes);
  if (!previous?.length)
    return [...accounts.filter(waits), ...accounts.filter((a) => !waits(a))].map((a) => a.id);
  const ids = accounts.map((a) => a.id);
  return [
    ...previous.filter((id) => ids.includes(id)),
    ...ids.filter((id) => !previous.includes(id)),
  ];
};
