/** Die Sitzung eines Kontos in der Demo: vergessen und beim Abruf prüfen, wie der Server. */
import { LOGIN_SECRETS } from "../pages/next-step.ts";
import { m } from "../paraglide/messages.js";
import { type DemoState, daysAgo, recipes } from "./data.ts";
import { DemoError } from "./route.ts";

/** Meldet das Konto für einen Abruf an, mit Sitzung oder Zugangsdaten; false, wenn es dafür dich braucht */
export function ensureSignedIn(a: DemoState["accounts"][number]) {
  if (recipes.find((r) => r.id === a.recipeId)?.kind !== "browser") return true;
  // Die Sitzung des Handyvertrags ist abgelaufen (data.ts)
  if (a.recipeId === "smartmobil-de") return (a.sessionSavedAt ?? "") >= daysAgo(1);
  if (a.credentialMode === "source" || LOGIN_SECRETS.every((k) => a.secretNames.includes(k)))
    a.sessionSavedAt ??= new Date().toISOString();
  return a.sessionSavedAt !== null;
}

/** Nicht, solange ein Abruf läuft oder das Login-Fenster offen ist: Beide speichern am Ende noch ihre Sitzung */
export function forgetSession(state: DemoState, accountId: string) {
  const a = state.accounts.find((x) => x.id === accountId);
  if (!a) throw new DemoError(m.error_account_not_found());
  const lastRun = state.runs.find((r) => r.id === a.lastRunId);
  if (lastRun?.status === "running" || lastRun?.status === "waiting")
    throw new DemoError(m.error_run_in_progress());
  if (a.login?.status === "open") throw new DemoError(m.error_login_window_open());
  a.sessionSavedAt = null;
}
