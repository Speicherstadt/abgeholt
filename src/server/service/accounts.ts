/** Konten: Geheimnisse und Zugangsdaten (verschlüsselt), Sitzung, Login-Fenster. Teil von createService (../service.ts). */
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { Session } from "../../recipe/browser.ts";
import type { LoginMethod, Recipe } from "../../recipe/contract.ts";
import {
  accountLoginMethod,
  canLogInAutomatically,
  offeredLoginMethods,
} from "../../recipe/login-methods.ts";
import { interactiveLogin, type LoginResult } from "../../recipe/login-window.ts";
import { parseTotpSecret } from "../../recipe/totp.ts";
import { accounts, runs } from "../db/schema.ts";
import { unreadableAsNull } from "../secrets.ts";
import { type Ctx, LOGIN_KEYS, type LoginState, runView, ServiceError } from "./context.ts";
import { validateCredentialSource } from "./credential-sources.ts";
import { heldInvoices } from "./held-invoices.ts";
import { discardForDeletedAccount } from "./target-accounts.ts";

function allowedSecretNames(recipe: Recipe): Set<string> {
  const names = new Set((recipe.secrets ?? []).map((s) => s.name));
  if (canLogInAutomatically(recipe)) for (const k of Object.values(LOGIN_KEYS)) names.add(k);
  return names;
}

function checkLoginMethod(recipe: Recipe, method: LoginMethod | null | undefined) {
  if (method && !offeredLoginMethods(recipe).some((o) => o.method === method))
    throw new ServiceError(
      400,
      "login_method_not_offered",
      `Das Rezept bietet diesen Anmeldeweg nicht an: ${method}`,
      { params: { method } },
    );
}

export async function accountView(c: Ctx, row: typeof accounts.$inferSelect) {
  const { db, cipher } = c;
  const { logins } = c.state;
  const secrets = await unreadableAsNull(cipher.decrypt(row.secretsCiphertext));
  const sessionUnreadable =
    row.sessionCiphertext !== null &&
    (await unreadableAsNull(cipher.decrypt(row.sessionCiphertext))) === null;
  const lastRun = db
    .select()
    .from(runs)
    .where(eq(runs.accountId, row.id))
    .orderBy(desc(runs.startedAt))
    .limit(1)
    .get();
  const login = logins.get(row.id);
  return {
    id: row.id,
    recipeId: row.recipeId,
    name: row.name,
    /** Nur die Namen; die Werte gibt die API nie heraus. */
    secretNames: Object.keys(secrets ?? {}).filter((k) => secrets?.[k]),
    /**
     * Benutzername der gespeicherten Zugangsdaten, damit das Formular ihn zeigt; kein Geheimnis wie Passwort und TOTP.
     * Bei einer Quelle keiner. Die REST-API gibt ihn nur der Oberfläche, nie an Tokens (../api/accounts.ts).
     */
    loginUsername: row.credentialMode === "stored" ? secrets?.[LOGIN_KEYS.username] || null : null,
    /** secret.key fehlt oder passt nicht: Gespeichertes neu hinterlegen bzw. neu anmelden */
    secretsUnreadable: secrets === null,
    sessionUnreadable,
    /** Zugangsdaten gespeichert oder aus einer Quelle (Vorlage und Verweis, nie die Werte) */
    credentialMode: row.credentialMode,
    credentialTemplate: row.credentialTemplate,
    credentialRef: row.credentialRef,
    /** Gewählter Anmeldeweg; null: nie gewählt, dann gilt die Vorgabe des Rezepts */
    loginMethod: row.loginMethod,
    /** Browser-Rezepte: gespeicherte Sitzung und wann */
    sessionSavedAt: sessionUnreadable ? null : row.sessionSavedAt,
    /** Erster Tag, ab dem Rechnungen geholt werden; null bei älteren Konten (dann ein Jahr zurück) */
    startDate: row.startDate,
    login: login
      ? {
          status: login.status,
          message: login.message,
          messageCode: login.messageCode,
          params: login.params,
          detail: login.detail,
        }
      : null,
    createdAt: row.createdAt,
    lastRun: lastRun ? runView(c, lastRun) : null,
    /** Offene Frage „N Rechnungen abgeholt. An <Ziele> senden?“ eines neuen Kontos (#84); sonst null */
    heldInvoices: heldInvoices(db, row),
  };
}

export async function listAccounts(c: Ctx) {
  const { db } = c;
  const rows = db.select().from(accounts).orderBy(asc(accounts.name)).all();
  return Promise.all(rows.map((row) => accountView(c, row)));
}

export function accountRow(c: Ctx, id: string) {
  const { db } = c;
  const row = db.select().from(accounts).where(eq(accounts.id, id)).get();
  if (!row) throw new ServiceError(404, "account_not_found", "Konto nicht gefunden");
  return row;
}

export async function getAccount(c: Ctx, id: string) {
  return accountView(c, accountRow(c, id));
}

export async function createAccount(
  c: Ctx,
  input: {
    recipeId: string;
    name: string;
    secrets?: Record<string, string>;
    /** YYYY-MM-DD; lässt sich danach nicht mehr ändern */
    startDate?: string;
    credentialMode?: "stored" | "source";
    credentialTemplate?: string;
    credentialRef?: string;
    loginMethod?: LoginMethod;
  },
) {
  const { db, cipher, recipeOrThrow } = c;
  const recipe = recipeOrThrow(input.recipeId);
  checkLoginMethod(recipe, input.loginMethod);
  const id = crypto.randomUUID();
  const mode = input.credentialMode ?? "stored";
  const source =
    mode === "source"
      ? validateCredentialSource(
          c.options.credentialSources ?? [],
          recipe,
          input.credentialTemplate,
          input.credentialRef,
        )
      : null;
  const allowed = onlyAllowed(allowedSecretNames(recipe), input.secrets);
  const secrets = source ? withoutLogin(allowed) : allowed;
  validateTotp(secrets);
  db.insert(accounts)
    .values({
      id,
      recipeId: recipe.id,
      name: input.name,
      secretsCiphertext: await cipher.encrypt(secrets),
      credentialMode: mode,
      credentialTemplate: source?.templateId ?? null,
      credentialRef: source?.ref ?? null,
      loginMethod: input.loginMethod ?? null,
      startDate: input.startDate ?? null,
    })
    .run();
  return getAccount(c, id);
}

export async function updateAccount(
  c: Ctx,
  id: string,
  input: {
    name?: string;
    secrets?: Record<string, string>;
    credentialMode?: "stored" | "source";
    credentialTemplate?: string;
    credentialRef?: string;
    /** null: Wahl vergessen, dann gilt die Vorgabe des Rezepts */
    loginMethod?: LoginMethod | null;
  },
) {
  const { db, cipher, recipeOrThrow } = c;
  const row = accountRow(c, id);
  const recipe = recipeOrThrow(row.recipeId);
  const patch: Partial<typeof accounts.$inferInsert> = {};
  if (input.name !== undefined) patch.name = input.name;
  checkLoginMethod(recipe, input.loginMethod);
  if (input.loginMethod !== undefined) patch.loginMethod = input.loginMethod;
  const mode = input.credentialMode ?? row.credentialMode;
  // Meldet sich das Konto nur noch im Login-Fenster an, prüft nur eine Änderung der Quelle: Sonst ließe sich ein Konto
  // nicht mehr speichern, dessen Rezept keinen automatischen Weg mehr hat
  const chosen = input.loginMethod === undefined ? row.loginMethod : input.loginMethod;
  const login = accountLoginMethod(recipe, chosen).mode;
  const checkSource =
    login === "auto" ||
    [input.credentialMode, input.credentialTemplate, input.credentialRef].some(
      (value) => value !== undefined,
    );
  const source =
    mode === "source" && checkSource
      ? validateCredentialSource(
          c.options.credentialSources ?? [],
          recipe,
          input.credentialTemplate ?? row.credentialTemplate ?? undefined,
          input.credentialRef ?? row.credentialRef ?? undefined,
        )
      : null;
  if (checkSource) {
    patch.credentialMode = mode;
    patch.credentialTemplate = source?.templateId ?? null;
    patch.credentialRef = source?.ref ?? null;
  }
  if (input.secrets !== undefined || mode !== row.credentialMode) {
    // Leere Werte behalten das gespeicherte Geheimnis; das Formular kennt es ja nicht.
    // "-" löscht es (etwa ein TOTP-Geheimnis, das nicht mehr gilt).
    const current = await unreadableAsNull(cipher.decrypt(row.secretsCiphertext));
    // Bei einer Quelle gehören keine Zugangsdaten ans Konto; gespeicherte login.* entfallen.
    const next = mode === "source" ? withoutLogin(current ?? {}) : { ...current };
    if (input.secrets) {
      for (const [k, v] of Object.entries(onlyAllowed(allowedSecretNames(recipe), input.secrets))) {
        if (mode === "source" && k.startsWith("login.")) continue;
        if (v === "-") delete next[k];
        else if (v) next[k] = v;
      }
    }
    validateTotp(next);
    // Unlesbares überschreiben nur neu eingegebene Werte, nie bloßes Speichern; außer bei einer Quelle oder einem Weg im
    // Login-Fenster, wenn das Rezept keine eigenen Geheimnisse hat: dann gibt es nichts einzugeben, und das Konto
    // bliebe unlesbar
    const nothingToEnter = (mode === "source" || login === "window") && !recipe.secrets?.length;
    if (current || nothingToEnter || Object.keys(next).length > 0)
      patch.secretsCiphertext = await cipher.encrypt(next);
  }
  if (Object.keys(patch).length > 0)
    db.update(accounts).set(patch).where(eq(accounts.id, id)).run();
  return getAccount(c, id);
}

/** Lehnt ab, solange ein Abruf läuft oder das Login-Fenster offen ist: Beide speichern am Ende noch ihre Sitzung. */
function requireIdle(c: Ctx, id: string) {
  const { running, logins } = c.state;
  if (running.has(id))
    throw new ServiceError(409, "run_in_progress", "Für dieses Konto läuft gerade ein Abruf");
  if (logins.get(id)?.status === "open")
    throw new ServiceError(409, "login_window_open", "Das Login-Fenster ist noch offen");
}

export function deleteAccount(c: Ctx, id: string) {
  const { db } = c;
  requireIdle(c, id);
  const deleted = db.transaction((tx) => {
    discardForDeletedAccount(tx, id);
    return tx.delete(accounts).where(eq(accounts.id, id)).returning({ id: accounts.id }).all();
  });
  if (deleted.length === 0)
    throw new ServiceError(404, "account_not_found", "Konto nicht gefunden");
}

/**
 * Speichert die Sitzung des Kontos. Ein abgeschlossenes Login-Fenster (abgebrochen, abgelaufen, gescheitert) ist
 * danach überholt, etwa nach einem Abruf mit automatischem Login: seine Meldung verschwindet vom Konto.
 * Mit `replaces` speichert sie nur, wenn am Konto noch diese Sitzung steht (verschlüsselt, null: keine). Das prüft das
 * Update selbst: Während des Verschlüsselns kann sie vergessen oder ersetzt werden (#246).
 */
export async function saveSession(
  c: Ctx,
  accountId: string,
  session: Session,
  replaces?: string | null,
) {
  const { db, cipher, iso } = c;
  const { logins } = c.state;
  const saved = db
    .update(accounts)
    .set({
      sessionCiphertext: await cipher.encrypt({ state: JSON.stringify(session) }),
      sessionSavedAt: iso(),
    })
    .where(
      and(
        eq(accounts.id, accountId),
        replaces === undefined ? undefined : sql`${accounts.sessionCiphertext} IS ${replaces}`,
      ),
    )
    .returning({ id: accounts.id })
    .all();
  if (saved.length === 0) return;
  if (logins.get(accountId)?.status !== "open") logins.delete(accountId);
}

export async function loadSession(
  c: Ctx,
  row: typeof accounts.$inferSelect,
): Promise<Session | null> {
  const { cipher } = c;
  if (!row.sessionCiphertext) return null;
  // Unlesbar gilt wie keine Sitzung: neu anmelden
  const state = (await unreadableAsNull(cipher.decrypt(row.sessionCiphertext)))?.state;
  return state ? (JSON.parse(state) as Session) : null;
}

/** Übernimmt eine Sitzung von anderswo (etwa vom eigenen Rechner auf einen Server). */
export async function importSession(c: Ctx, accountId: string, session: Session) {
  const { recipeOrThrow } = c;
  const row = accountRow(c, accountId);
  if (recipeOrThrow(row.recipeId).kind !== "browser") {
    throw new ServiceError(400, "session_browser_only", "Nur Browser-Rezepte haben eine Sitzung");
  }
  await saveSession(c, accountId, session);
  return getAccount(c, accountId);
}

/** Vergisst die Sitzung (Abmelden in Abgeholt; im Portal bleibt sie, bis sie abläuft). */
export async function forgetSession(c: Ctx, accountId: string) {
  const { db } = c;
  accountRow(c, accountId);
  requireIdle(c, accountId);
  db.update(accounts)
    .set({ sessionCiphertext: null, sessionSavedAt: null })
    .where(eq(accounts.id, accountId))
    .run();
  return getAccount(c, accountId);
}

/** Öffnet das Login-Fenster für ein Konto; das Ergebnis steht danach am Konto (`login`). */
export async function startLogin(c: Ctx, accountId: string) {
  const { options, recipeOrThrow } = c;
  const { running, logins } = c.state;
  const row = accountRow(c, accountId);
  const recipe = recipeOrThrow(row.recipeId);
  if (recipe.kind !== "browser")
    throw new ServiceError(
      400,
      "login_browser_only",
      "Nur Browser-Rezepte brauchen eine Anmeldung",
    );
  if (logins.get(accountId)?.status === "open")
    throw new ServiceError(409, "login_window_already_open", "Das Login-Fenster ist schon offen");
  if (running.has(accountId))
    throw new ServiceError(409, "run_in_progress", "Für dieses Konto läuft gerade ein Abruf");
  const entry: LoginState = {
    status: "open",
    message: null,
    messageCode: null,
    params: {},
    detail: null,
    done: Promise.resolve(),
  };
  logins.set(accountId, entry);
  entry.done = (async () => {
    const result: LoginResult = await (options.interactiveLogin ?? interactiveLogin)({
      recipe,
      session: await loadSession(c, row),
      browser: options.browser,
    }).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      return { status: "failed", messageCode: "login_failed", message, detail: message };
    });
    if (result.status === "ok") {
      await saveSession(c, accountId, result.session);
      Object.assign(entry, { status: "ok", message: null, messageCode: null, detail: null });
    } else {
      Object.assign(entry, {
        status: result.status,
        message: result.message,
        messageCode: result.messageCode,
        detail: result.detail ?? null,
      });
    }
  })();
  return getAccount(c, accountId);
}

function onlyAllowed(
  names: Set<string>,
  input: Record<string, string> | undefined,
): Record<string, string> {
  return Object.fromEntries(Object.entries(input ?? {}).filter(([k]) => names.has(k)));
}

/** Ohne Zugangsdaten-Schlüssel (login.*); die kommen bei einer Quelle nicht ans Konto. */
function withoutLogin(secrets: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(secrets).filter(([k]) => !k.startsWith("login.")));
}

function validateTotp(secrets: Record<string, string>) {
  const value = secrets[LOGIN_KEYS.totp];
  if (!value) return;
  try {
    parseTotpSecret(value);
  } catch {
    throw new ServiceError(
      400,
      "totp_secret_invalid",
      "TOTP-Geheimnis ist ungültig (Base32 oder otpauth://-Link erwartet)",
    );
  }
}
