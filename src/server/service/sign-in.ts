/**
 * Braucht ein Konto dich für die Anmeldung? Für den Punkt in der Navigation (overview.ts) und den Rat der
 * MCP-Werkzeuge (../mcp/tools.ts). Die Kontenliste hat dieselben Regeln in src/ui/pages/next-step.ts, weil die
 * Oberfläche keinen Code vom Server lädt.
 */
import type { accountView } from "./accounts.ts";
import { LOGIN_KEYS } from "./context.ts";
import type { listRecipes } from "./recipes.ts";

type Account = Awaited<ReturnType<typeof accountView>>;
type RecipeView = ReturnType<typeof listRecipes>[number];

/** Meldet sich der nächste Abruf auf dem Weg des Kontos selbst an? Wie `autoLoginReady` in der Oberfläche */
export function signsInByItself(a: Account, recipe: RecipeView | undefined): boolean {
  const method = a.loginMethod ?? recipe?.defaultLoginMethod;
  const automatic = recipe?.loginMethods.some((o) => o.method === method && o.mode === "auto");
  if (!automatic) return false;
  const needed =
    method === "password" ? [LOGIN_KEYS.username, LOGIN_KEYS.password] : [LOGIN_KEYS.username];
  return a.credentialMode === "source" || needed.every((k) => a.secretNames.includes(k));
}

/**
 * Ohne Sitzung und ohne automatischen Login (neues Konto, „Sitzung vergessen“) kann ein Abruf nur scheitern. Solange
 * einer läuft, entscheidet sein Ergebnis. Wie `needsSignIn` in der Oberfläche.
 */
export function needsSignIn(a: Account, recipe: RecipeView | undefined): boolean {
  const active = a.lastRun?.status === "running" || a.lastRun?.status === "waiting";
  return recipe?.kind === "browser" && !a.sessionSavedAt && !active && !signsInByItself(a, recipe);
}
