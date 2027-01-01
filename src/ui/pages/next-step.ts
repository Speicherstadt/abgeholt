/**
 * Der nächste sinnvolle Schritt für ein Konto in der Kontenliste (AccountList.tsx) und was das Menü daneben
 * als zweiten Weg anbietet. Ohne Oberfläche, damit Vitest beides direkt prüfen kann.
 */
import type { Account, Recipe } from "../api.ts";

export type Step = "code" | "secrets" | "login" | "retry" | "fetch";

/** Schlüssel der Zugangsdaten bei den Geheimnissen des Kontos (LOGIN_KEYS in src/server/service/context.ts) */
export const LOGIN_SECRETS = ["login.username", "login.password"];

/**
 * Meldet sich der nächste Abruf selbst an? Ja, wenn der Weg des Kontos (#144, sonst der Standardweg des Rezepts)
 * automatisch geht und die Zugangsdaten dafür am Konto stehen oder aus einer Quelle kommen (#65). Dieselbe Regel wie
 * `accountLoginMethod` und `hasCredentials` in src/recipe/login-methods.ts: Mit Code reicht der Benutzer.
 */
export const autoLoginReady = (
  a: Pick<Account, "loginMethod" | "credentialMode" | "secretNames">,
  recipe: Recipe | undefined,
) => {
  const method = a.loginMethod ?? recipe?.defaultLoginMethod;
  const automatic = recipe?.loginMethods.some((o) => o.method === method && o.mode === "auto");
  if (!automatic) return false;
  const needed = method === "password" ? LOGIN_SECRETS : LOGIN_SECRETS.slice(0, 1);
  return a.credentialMode === "source" || needed.every((k) => a.secretNames.includes(k));
};

/**
 * Wie ein erneuter Abruf nach „Anmeldung nötig“ angemeldet ist: mit der inzwischen gespeicherten Sitzung
 * (`session`), über den automatischen Login (`auto`) oder gar nicht (null, dann hilft nur das Login-Fenster).
 * Ist Gespeichertes nicht lesbar, geht das vor: null, passend zum Schritt aus `nextStep`.
 */
export const signInBy = (a: Account, recipe: Recipe | undefined): "session" | "auto" | null => {
  const run = a.lastRun;
  if (recipe?.kind !== "browser" || run?.status !== "login_required") return null;
  if (a.secretsUnreadable || a.sessionUnreadable) return null;
  if (a.sessionSavedAt && a.sessionSavedAt > run.startedAt) return "session";
  return autoLoginReady(a, recipe) && run.errors.length === 0 ? "auto" : null;
};

/**
 * Nach „Anmeldung nötig“ ist der Schritt „Anmelden“ (Login-Fenster), außer
 * - die Sitzung ist schon neuer als der gescheiterte Abruf, oder
 * - das Rezept meldet sich selbst an (autoLogin), Zugangsdaten stehen am Konto und der letzte Abruf endete ohne
 *   Fehler, hat also keinen Login versucht.
 *
 * Dann „Erneut abrufen“: Nur der Abruf führt den automatischen Login aus (src/recipe/execute.ts). Hat der Abruf
 * Fehler, ist die Anmelde-Prüfung oder der Login gescheitert oder die Sitzung mitten im Abruf abgelaufen (#133);
 * dann bleibt es beim Login-Fenster, sonst schlägt ein Abruf nach dem anderen am selben Login fehl.
 *
 * Ohne Sitzung und ohne automatischen Login (etwa nach „Sitzung vergessen“, #246) könnte ein Abruf nur scheitern:
 * auch dann „Anmelden“. Solange ein Abruf läuft, wechselt der Knopf nicht.
 */
export const nextStep = (a: Account, recipe: Recipe | undefined): Step => {
  const run = a.lastRun;
  const browser = recipe?.kind === "browser";
  if (run?.status === "waiting" && run.prompt) return "code";
  if (a.secretsUnreadable) return "secrets";
  if (browser && a.sessionUnreadable) return "login";
  if (browser && run?.status === "login_required") return signInBy(a, recipe) ? "retry" : "login";
  if (browser && !a.sessionSavedAt && !run) return "login";
  const active = run?.status === "running" || run?.status === "waiting";
  if (browser && !a.sessionSavedAt && !active && !autoLoginReady(a, recipe)) return "login";
  if (run?.status === "failed" || run?.status === "login_required") return "retry";
  return "fetch";
};

/**
 * Der zweite Weg im Menü neben dem nächsten Schritt: bei Browser-Rezepten „Neu anmelden“. Ist „Anmelden“ selbst der
 * Schritt, weil der automatische Login gescheitert ist, steht dort „Erneut abrufen“: Nach geänderten
 * Zugangsdaten startet der Nutzer so den nächsten Versuch, ohne Abruf auf Abruf von selbst.
 */
export const secondStep = (a: Account, recipe: Recipe | undefined): Step | null => {
  if (recipe?.kind !== "browser") return null;
  if (nextStep(a, recipe) !== "login") return "login";
  return a.lastRun?.status === "login_required" && autoLoginReady(a, recipe) ? "retry" : null;
};
