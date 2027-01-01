/**
 * Der nächste sinnvolle Schritt für ein Konto in der Kontenliste (AccountList.tsx). Ohne Oberfläche, damit ihn
 * Vitest direkt prüfen kann.
 */
import type { Account, Recipe } from "../api.ts";

export type Step = "code" | "secrets" | "login" | "retry" | "fetch";

/** Schlüssel der Zugangsdaten bei den Geheimnissen des Kontos (LOGIN_KEYS in src/server/service/context.ts) */
export const LOGIN_SECRETS = ["login.username", "login.password"];

/** Kann sich der Abruf selbst anmelden: Rezept mit Login, Zugangsdaten am Konto oder aus einer Quelle? */
const autoLoginReady = (a: Account, recipe: Recipe | undefined) =>
  recipe?.kind === "browser" &&
  recipe.autoLogin &&
  !a.secretsUnreadable &&
  (a.credentialMode === "source" || LOGIN_SECRETS.every((k) => a.secretNames.includes(k)));

/**
 * Womit sich ein erneuter Abruf nach „Anmeldung nötig“ anmeldet: mit der inzwischen gespeicherten Sitzung
 * (`session`), mit den Zugangsdaten (`auto`) oder gar nicht (null, dann hilft das Login-Fenster). Hat der letzte
 * Abruf Fehler, ist der Login daran schon gescheitert oder die Sitzung mitten im Abruf abgelaufen: nicht `auto`,
 * sonst schlägt ein Abruf nach dem anderen am selben Login fehl.
 */
export const signInBy = (a: Account, recipe: Recipe | undefined): "session" | "auto" | null => {
  const run = a.lastRun;
  if (recipe?.kind !== "browser" || run?.status !== "login_required") return null;
  if (a.sessionSavedAt && a.sessionSavedAt > run.startedAt) return "session";
  return autoLoginReady(a, recipe) && run.errors.length === 0 ? "auto" : null;
};

/** Nach „Anmeldung nötig“ ist das „Anmelden“ (Login-Fenster), außer der Abruf kann sich selbst anmelden */
export const nextStep = (a: Account, recipe: Recipe | undefined): Step => {
  const run = a.lastRun;
  const browser = recipe?.kind === "browser";
  if (run?.status === "waiting" && run.prompt) return "code";
  if (a.secretsUnreadable) return "secrets";
  if (browser && a.sessionUnreadable) return "login";
  if (browser && run?.status === "login_required") return signInBy(a, recipe) ? "retry" : "login";
  if (browser && !a.sessionSavedAt && !run) return "login";
  if (run?.status === "failed" || run?.status === "login_required") return "retry";
  return "fetch";
};

/**
 * Steht „Erneut abrufen“ zusätzlich im Menü? Ist der automatische Login gescheitert, ist „Anmelden“ der Schritt;
 * mit korrigierten Zugangsdaten startet der Nutzer hier den nächsten Versuch.
 */
export const canRetryInMenu = (a: Account, recipe: Recipe | undefined) =>
  a.lastRun?.status === "login_required" &&
  nextStep(a, recipe) === "login" &&
  autoLoginReady(a, recipe);
