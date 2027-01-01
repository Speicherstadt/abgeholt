/** Die Sitzung eines Kontos in der Demo: vergessen und beim Abruf prüfen, wie der Server. */
import { m } from "../paraglide/messages.js";
import { type DemoState, daysAgo, recipes } from "./data.ts";
import { DemoError } from "./route.ts";

/** Ist das Konto beim Abruf angemeldet? Ohne Sitzung meldet es sich mit Zugangsdaten an, sonst braucht es dich */
export function signedIn(a: DemoState["accounts"][number]) {
  if (recipes.find((r) => r.id === a.recipeId)?.kind !== "browser") return true;
  // Die Sitzung des Handyvertrags ist abgelaufen (data.ts)
  if (a.recipeId === "smartmobil-de") return (a.sessionSavedAt ?? "") >= daysAgo(1);
  if (a.credentialMode === "source" || a.secretNames.includes("login.username"))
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
