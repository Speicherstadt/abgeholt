/** Zugangsdaten-Quellen in der Demo: die Vorlagen und Modus, Vorlage und Verweis am Konto, wie der Server sie hält. */
import type { Account } from "../api.ts";
import { credentialSources } from "./data.ts";
import type { Body, Route } from "./route.ts";

export const credentialSourceRoutes: Route[] = [
  ["GET", /^\/credential-sources$/, () => ({ data: credentialSources })],
];

/** Modus, Vorlage und Verweis aus dem Body; bei gespeicherten Zugangsdaten ohne Vorlage und Verweis */
export function credentialFields(
  b: Body,
): Pick<Account, "credentialMode" | "credentialTemplate" | "credentialRef"> {
  const source = b.credentialMode === "source";
  return {
    credentialMode: source ? "source" : "stored",
    credentialTemplate:
      source && typeof b.credentialTemplate === "string" ? b.credentialTemplate : null,
    credentialRef: source && typeof b.credentialRef === "string" ? b.credentialRef : null,
  };
}

/** Namen der Geheimnisse mit Wert; bei einer Quelle ohne login.* */
export const secretNamesOf = (b: Body) =>
  Object.entries((b.secrets ?? {}) as Record<string, string>)
    .filter(([k, v]) => v && !(b.credentialMode === "source" && k.startsWith("login.")))
    .map(([k]) => k);

/** Gewählter Anmeldeweg aus dem Body; ohne Wahl bleibt der bisherige */
export const loginMethodOf = (b: Body, previous: Account["loginMethod"]) =>
  b.loginMethod === undefined ? previous : (b.loginMethod as Account["loginMethod"]);

/** Benutzername der gespeicherten Zugangsdaten, wie der Server ihn der Oberfläche gibt; bei einer Quelle keiner */
export const loginUsernameOf = (b: Body) =>
  b.credentialMode === "source"
    ? null
    : ((b.secrets ?? {}) as Record<string, string>)["login.username"] || null;

/** Wie der Server beim Ändern: leere Geheimnisse bleiben, „-“ löscht, eine Quelle verwirft login.* */
export function patchSecrets(
  a: Pick<Account, "secretNames" | "loginUsername" | "credentialMode">,
  b: Body,
) {
  const source = (b.credentialMode ?? a.credentialMode) === "source";
  const changes = Object.entries((b.secrets ?? {}) as Record<string, string>).filter(
    ([k, v]) => v && !(source && k.startsWith("login.")),
  );
  const names = new Set(a.secretNames.filter((k) => !(source && k.startsWith("login."))));
  for (const [k, v] of changes) {
    if (v === "-") names.delete(k);
    else names.add(k);
  }
  const typed = changes.find(([k]) => k === "login.username")?.[1];
  const loginUsername = source ? null : typed ? (typed === "-" ? null : typed) : a.loginUsername;
  return { secretNames: [...names], loginUsername };
}
