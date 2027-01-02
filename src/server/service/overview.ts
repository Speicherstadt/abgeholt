/** Stand für die Punkte in der Navigation. Teil von createService (../service.ts). */
import { eq } from "drizzle-orm";
import { deliveries } from "../db/schema.ts";
import { listAccounts } from "./accounts.ts";
import type { Ctx } from "./context.ts";
import { listRecipes } from "./recipes.ts";
import { needsSignIn } from "./sign-in.ts";

/** Wartet das Ergebnis des letzten Abrufs auf dich? */
const WAITS_FOR_YOU = ["failed", "login_required", "waiting"];

/**
 * Was Handeln braucht, für die Punkte in der Navigation. Ein Konto mit offener Frage „An die Ziele senden?“ (#84) oder
 * ohne Anmeldung zählt wie eines mit Fehler, ebenso eines mit nicht lesbarem Gespeicherten, aber jedes nur einmal.
 * Dieselben stehen in der Kontenliste oben (src/ui/account-order.ts). Wer die Konten schon geladen hat, gibt sie mit:
 * Jedes Laden entschlüsselt alle Sitzungen.
 */
export async function overview(c: Ctx, loaded?: Awaited<ReturnType<typeof listAccounts>>) {
  const recipes = new Map(listRecipes(c).map((r) => [r.id, r]));
  const attention = (loaded ?? (await listAccounts(c))).filter(
    (a) =>
      a.heldInvoices ||
      a.secretsUnreadable ||
      a.sessionUnreadable ||
      WAITS_FOR_YOU.includes(a.lastRun?.status ?? "") ||
      needsSignIn(a, recipes.get(a.recipeId)),
  );
  const failedDeliveries = c.db
    .select({ id: deliveries.id })
    .from(deliveries)
    .where(eq(deliveries.status, "failed"))
    .all().length;
  return {
    accountsNeedingAttention: attention.length,
    failedDeliveries,
    fetchingAll: c.state.batch !== null,
  };
}
