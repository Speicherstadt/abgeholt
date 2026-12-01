/**
 * Die Abläufe der App über der Datenbank: Konten, Abrufe, Rechnungen, Webhook-Ziele, Zustellungen.
 * REST (api.ts) und Tests rufen nur diese Funktionen.
 */
import { readFile } from "node:fs/promises";
import { and, asc, desc, eq, inArray, lte, sql } from "drizzle-orm";
import type { BrowserSettings, Session } from "../recipe/browser.ts";
import type { Recipe } from "../recipe/contract.ts";
import { executeRecipe } from "../recipe/execute.ts";
import type { LoadedRecipe, RecipeLoadError } from "../recipe/loader.ts";
import { interactiveLogin } from "../recipe/login-window.ts";
import { type MailSource, waitForCode } from "../recipe/mail-code.ts";
import { parseTotpSecret } from "../recipe/totp.ts";
import type { Db } from "./db/index.ts";
import { accounts, deliveries, invoices, runs, settings, webhooks } from "./db/schema.ts";
import { imapSource, type MailSettings, testMailbox } from "./mail.ts";
import type { Cipher } from "./secrets.ts";
import { resolveInDataDir, safeName, storeInvoiceFile } from "./storage.ts";
import { attemptDelivery } from "./webhook/deliver.ts";
import { type PlaceholderValues, unknownPlaceholders } from "./webhook/template.ts";

/** Wartezeit vor dem n-ten Wiederholungsversuch; danach gilt die Zustellung als gescheitert. */
export const retryDelaysMs = [
  60_000,
  5 * 60_000,
  30 * 60_000,
  2 * 3600_000,
  6 * 3600_000,
  24 * 3600_000,
];

export class ServiceError extends Error {
  constructor(
    readonly status: 400 | 404 | 409,
    message: string,
  ) {
    super(message);
  }
}

export interface ServiceOptions {
  db: Db;
  dataDir: string;
  recipes: Map<string, LoadedRecipe>;
  recipeErrors?: RecipeLoadError[];
  cipher: Cipher;
  browser?: BrowserSettings;
  fetch?: typeof fetch;
  now?: () => Date;
  /** Login-Fenster; in Tests ersetzbar */
  interactiveLogin?: typeof interactiveLogin;
  /** Wie lange ein Abruf auf eine Eingabe wartet */
  askTimeoutMs?: number;
  /** Postfach für Einmalcodes; in Tests ersetzbar */
  mailSource?: (settings: MailSettings) => MailSource;
  testMailbox?: (settings: MailSettings) => Promise<{ messages: number }>;
}

/** Zugangsdaten liegen mit diesen Schlüsseln bei den Geheimnissen des Kontos. */
const LOGIN_KEYS = { username: "login.username", password: "login.password", totp: "login.totp" };

export type Service = ReturnType<typeof createService>;

export function createService(options: ServiceOptions) {
  const { db, dataDir, recipes, cipher } = options;
  const now = options.now ?? (() => new Date());
  const iso = () => now().toISOString();
  const running = new Map<string, Promise<void>>();
  /** Offene Fragen laufender Abrufe an den Nutzer, je Abruf höchstens eine */
  const prompts = new Map<
    string,
    { id: string; kind: "code"; label: string; answer(code: string): void }
  >();
  /** Login-Fenster je Konto */
  const logins = new Map<
    string,
    {
      status: "open" | "ok" | "cancelled" | "timeout" | "failed";
      message: string | null;
      done: Promise<void>;
    }
  >();
  let delivering: Promise<void> | null = null;

  function recipeOrThrow(id: string) {
    const loaded = recipes.get(id);
    if (!loaded) throw new ServiceError(400, `Unbekanntes Rezept „${id}“`);
    return loaded.recipe;
  }

  function allowedSecretNames(recipe: Recipe): Set<string> {
    const names = new Set((recipe.secrets ?? []).map((s) => s.name));
    if (recipe.kind === "browser" && recipe.login)
      for (const k of Object.values(LOGIN_KEYS)) names.add(k);
    return names;
  }

  // --- Rezepte ---------------------------------------------------------------------------------

  function listRecipes() {
    return [...recipes.values()].map(({ recipe, readme }) => ({
      id: recipe.id,
      name: recipe.name,
      version: recipe.version,
      kind: recipe.kind,
      secrets: recipe.secrets ?? [],
      /** Kann sich mit hinterlegten Zugangsdaten selbst anmelden */
      autoLogin: recipe.kind === "browser" && typeof recipe.login === "function",
      readme,
    }));
  }

  // --- Konten ----------------------------------------------------------------------------------

  async function accountView(row: typeof accounts.$inferSelect) {
    const secrets = await cipher.decrypt(row.secretsCiphertext);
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
      secretNames: Object.keys(secrets).filter((k) => secrets[k]),
      /** Browser-Rezepte: gespeicherte Sitzung und wann */
      sessionSavedAt: row.sessionSavedAt,
      login: login ? { status: login.status, message: login.message } : null,
      createdAt: row.createdAt,
      lastRun: lastRun ? runView(lastRun) : null,
    };
  }

  async function listAccounts() {
    const rows = db.select().from(accounts).orderBy(asc(accounts.name)).all();
    return Promise.all(rows.map(accountView));
  }

  function accountRow(id: string) {
    const row = db.select().from(accounts).where(eq(accounts.id, id)).get();
    if (!row) throw new ServiceError(404, "Konto nicht gefunden");
    return row;
  }

  async function getAccount(id: string) {
    return accountView(accountRow(id));
  }

  async function createAccount(input: {
    recipeId: string;
    name: string;
    secrets?: Record<string, string>;
  }) {
    const recipe = recipeOrThrow(input.recipeId);
    const id = crypto.randomUUID();
    const secrets = onlyAllowed(allowedSecretNames(recipe), input.secrets);
    validateTotp(secrets);
    db.insert(accounts)
      .values({
        id,
        recipeId: recipe.id,
        name: input.name,
        secretsCiphertext: await cipher.encrypt(secrets),
      })
      .run();
    return getAccount(id);
  }

  async function updateAccount(
    id: string,
    input: { name?: string; secrets?: Record<string, string> },
  ) {
    const row = accountRow(id);
    const recipe = recipeOrThrow(row.recipeId);
    const patch: Partial<typeof accounts.$inferInsert> = {};
    if (input.name !== undefined) patch.name = input.name;
    if (input.secrets) {
      // Leere Werte behalten das gespeicherte Geheimnis; das Formular kennt es ja nicht.
      // "-" löscht es (etwa ein TOTP-Geheimnis, das nicht mehr gilt).
      const current = await cipher.decrypt(row.secretsCiphertext);
      const next = { ...current };
      for (const [k, v] of Object.entries(onlyAllowed(allowedSecretNames(recipe), input.secrets))) {
        if (v === "-") delete next[k];
        else if (v) next[k] = v;
      }
      validateTotp(next);
      patch.secretsCiphertext = await cipher.encrypt(next);
    }
    if (Object.keys(patch).length > 0)
      db.update(accounts).set(patch).where(eq(accounts.id, id)).run();
    return getAccount(id);
  }

  function deleteAccount(id: string) {
    if (running.has(id)) throw new ServiceError(409, "Für dieses Konto läuft gerade ein Abruf");
    if (logins.get(id)?.status === "open")
      throw new ServiceError(409, "Das Login-Fenster ist noch offen");
    const deleted = db
      .delete(accounts)
      .where(eq(accounts.id, id))
      .returning({ id: accounts.id })
      .all();
    if (deleted.length === 0) throw new ServiceError(404, "Konto nicht gefunden");
  }

  async function saveSession(accountId: string, session: Session) {
    db.update(accounts)
      .set({
        sessionCiphertext: await cipher.encrypt({ state: JSON.stringify(session) }),
        sessionSavedAt: iso(),
      })
      .where(eq(accounts.id, accountId))
      .run();
  }

  async function loadSession(row: typeof accounts.$inferSelect): Promise<Session | null> {
    if (!row.sessionCiphertext) return null;
    const { state } = await cipher.decrypt(row.sessionCiphertext);
    return state ? (JSON.parse(state) as Session) : null;
  }

  /** Übernimmt eine Sitzung von anderswo (etwa vom eigenen Rechner auf einen Server). */
  async function importSession(accountId: string, session: Session) {
    const row = accountRow(accountId);
    if (recipeOrThrow(row.recipeId).kind !== "browser") {
      throw new ServiceError(400, "Nur Browser-Rezepte haben eine Sitzung");
    }
    await saveSession(accountId, session);
    return getAccount(accountId);
  }

  /** Vergisst die Sitzung (Abmelden in Abgeholt; im Portal bleibt sie, bis sie abläuft). */
  async function forgetSession(accountId: string) {
    accountRow(accountId);
    db.update(accounts)
      .set({ sessionCiphertext: null, sessionSavedAt: null })
      .where(eq(accounts.id, accountId))
      .run();
    return getAccount(accountId);
  }

  /** Öffnet das Login-Fenster für ein Konto; das Ergebnis steht danach am Konto (`login`). */
  async function startLogin(accountId: string) {
    const row = accountRow(accountId);
    const recipe = recipeOrThrow(row.recipeId);
    if (recipe.kind !== "browser")
      throw new ServiceError(400, "Nur Browser-Rezepte brauchen eine Anmeldung");
    if (logins.get(accountId)?.status === "open")
      throw new ServiceError(409, "Das Login-Fenster ist schon offen");
    if (running.has(accountId))
      throw new ServiceError(409, "Für dieses Konto läuft gerade ein Abruf");
    const entry = { status: "open" as const, message: null, done: Promise.resolve() } as {
      status: "open" | "ok" | "cancelled" | "timeout" | "failed";
      message: string | null;
      done: Promise<void>;
    };
    logins.set(accountId, entry);
    entry.done = (async () => {
      const result = await (options.interactiveLogin ?? interactiveLogin)({
        recipe,
        session: await loadSession(row),
        browser: options.browser,
      }).catch((error: unknown) => ({
        status: "failed" as const,
        message: error instanceof Error ? error.message : String(error),
      }));
      if (result.status === "ok") {
        await saveSession(accountId, result.session);
        entry.status = "ok";
        entry.message = null;
      } else {
        entry.status = result.status;
        entry.message = result.message;
      }
    })();
    return getAccount(accountId);
  }

  // --- Postfach für Einmalcodes ------------------------------------------------------------------

  async function loadMailSettings(): Promise<MailSettings | null> {
    const row = db.select().from(settings).where(eq(settings.key, "mail")).get();
    if (!row) return null;
    const v = await cipher.decrypt(row.valueCiphertext);
    return {
      host: v.host ?? "",
      port: Number(v.port),
      user: v.user ?? "",
      password: v.password ?? "",
      folder: v.folder || "INBOX",
    };
  }

  /** Einstellungen ohne Passwort, für die Oberfläche */
  async function getMailSettings() {
    const mail = await loadMailSettings();
    if (!mail) return null;
    const { password, ...rest } = mail;
    return { ...rest, hasPassword: password !== "" };
  }

  async function saveMailSettings(input: {
    host: string;
    port: number;
    user: string;
    password?: string;
    folder?: string;
  }) {
    const current = await loadMailSettings();
    const password = input.password || current?.password || "";
    if (!password) throw new ServiceError(400, "Passwort fehlt");
    const value = {
      host: input.host.trim(),
      port: String(input.port),
      user: input.user.trim(),
      password,
      folder: input.folder?.trim() || "INBOX",
    };
    db.insert(settings)
      .values({ key: "mail", valueCiphertext: await cipher.encrypt(value), updatedAt: iso() })
      .onConflictDoUpdate({
        target: settings.key,
        set: { valueCiphertext: await cipher.encrypt(value), updatedAt: iso() },
      })
      .run();
    return getMailSettings();
  }

  function deleteMailSettings() {
    db.delete(settings).where(eq(settings.key, "mail")).run();
  }

  async function testMail() {
    const mail = await loadMailSettings();
    if (!mail) throw new ServiceError(400, "Kein Postfach hinterlegt");
    try {
      return await (options.testMailbox ?? testMailbox)(mail);
    } catch (error) {
      throw new ServiceError(400, error instanceof Error ? error.message : String(error));
    }
  }

  // --- Abrufe ----------------------------------------------------------------------------------

  function runView(row: typeof runs.$inferSelect) {
    const prompt = prompts.get(row.id);
    return {
      ...row,
      errors: JSON.parse(row.errors) as { step: string; message: string; invoiceId?: string }[],
      log: JSON.parse(row.log) as string[],
      /** Offene Frage an den Nutzer (Status „waiting“) */
      prompt: prompt ? { id: prompt.id, kind: prompt.kind, label: prompt.label } : null,
    };
  }

  function defaultSince(accountId: string): string {
    const lastOk = db
      .select({ startedAt: runs.startedAt })
      .from(runs)
      .where(and(eq(runs.accountId, accountId), eq(runs.status, "ok")))
      .orderBy(desc(runs.startedAt))
      .limit(1)
      .get();
    const d = new Date(lastOk ? lastOk.startedAt : now());
    // Nach einem erfolgreichen Abruf 31 Tage zurück (Rechnungen erscheinen manchmal verspätet),
    // beim ersten Abruf ein Jahr; schon Abgeholtes überspringt der Abruf ohnehin
    d.setUTCDate(d.getUTCDate() - (lastOk ? 31 : 365));
    return d.toISOString().slice(0, 10);
  }

  /** Startet einen Abruf im Hintergrund und gibt ihn sofort zurück. */
  async function startRun(accountId: string, input: { since?: string } = {}) {
    const account = accountRow(accountId);
    if (running.has(accountId))
      throw new ServiceError(409, "Für dieses Konto läuft schon ein Abruf");
    if (logins.get(accountId)?.status === "open")
      throw new ServiceError(409, "Das Login-Fenster ist noch offen");
    const recipe = recipeOrThrow(account.recipeId);
    const id = crypto.randomUUID();
    const since = input.since ?? defaultSince(accountId);
    db.insert(runs)
      .values({
        id,
        accountId,
        recipeId: recipe.id,
        recipeVersion: recipe.version,
        status: "running",
        since,
        startedAt: iso(),
      })
      .run();

    const log: string[] = [];
    const setStatus = (status: "running" | "waiting") =>
      db.update(runs).set({ status }).where(eq(runs.id, id)).run();

    const task = (async () => {
      const stored = await cipher.decrypt(account.secretsCiphertext);
      const secrets = Object.fromEntries(
        Object.entries(stored).filter(([k]) => !k.startsWith("login.")),
      );
      const credentials = stored[LOGIN_KEYS.username]
        ? {
            username: stored[LOGIN_KEYS.username]!,
            password: stored[LOGIN_KEYS.password] ?? "",
            totpSecret: stored[LOGIN_KEYS.totp],
          }
        : null;
      const known = new Set(
        db
          .select({ invoiceId: invoices.invoiceId })
          .from(invoices)
          .where(eq(invoices.recipeId, recipe.id))
          .all()
          .map((r) => r.invoiceId),
      );
      const result = await executeRecipe({
        recipe,
        secrets,
        credentials,
        session: await loadSession(account),
        onSession: (session) => saveSession(accountId, session),
        browser: options.browser,
        since,
        isKnown: (invoiceId) => known.has(invoiceId),
        askCode: (label, signal) =>
          new Promise<string>((resolve, reject) => {
            const timer = setTimeout(
              () => {
                prompts.delete(id);
                setStatus("running");
                reject(new Error(`Eingabe nötig: keine Antwort auf „${label}“ in 10 Minuten`));
              },
              options.askTimeoutMs ?? 10 * 60_000,
            );
            signal.addEventListener("abort", () => {
              clearTimeout(timer);
              prompts.delete(id);
              reject(new Error("abgebrochen"));
            });
            prompts.set(id, {
              id: crypto.randomUUID(),
              kind: "code",
              label,
              answer: (code) => {
                clearTimeout(timer);
                prompts.delete(id);
                setStatus("running");
                resolve(code);
              },
            });
            setStatus("waiting");
          }),
        mailCode: async (mailOptions, signal) => {
          const mail = await loadMailSettings();
          if (!mail) return null;
          // Etwas vor jetzt: die Mail kann schon unterwegs sein, und die Uhren gehen auseinander
          const since = new Date(now().getTime() - 60_000);
          try {
            return await waitForCode((options.mailSource ?? imapSource)(mail), mailOptions, {
              since,
              signal,
            });
          } catch (error) {
            log.push(`✉ Postfach: ${error instanceof Error ? error.message : String(error)}`);
            return null;
          }
        },
        log: (line) => {
          log.push(line);
          db.update(runs)
            .set({ log: JSON.stringify(log) })
            .where(eq(runs.id, id))
            .run();
        },
        fetch: options.fetch,
        onInvoice: async (ref, file) => {
          const stored = await storeInvoiceFile(dataDir, recipe.id, ref.id, file.kind, file.bytes);
          const invoiceRowId = crypto.randomUUID();
          db.transaction((tx) => {
            tx.insert(invoices)
              .values({
                id: invoiceRowId,
                recipeId: recipe.id,
                accountId,
                runId: id,
                invoiceId: ref.id,
                date: ref.date,
                total: Number.isInteger(ref.total) ? ref.total : null,
                currency: ref.total !== undefined ? (ref.currency ?? "EUR") : null,
                title: ref.title ?? null,
                kind: file.kind,
                path: stored.path,
                sha256: stored.sha256,
                size: stored.size,
                originalFilename: file.filename ?? null,
                fetchedAt: iso(),
              })
              .run();
            enqueueDeliveries(tx, invoiceRowId);
          });
          known.add(ref.id);
        },
      }).catch((error: unknown) => ({
        status: "failed" as const,
        found: 0,
        downloaded: 0,
        skipped: 0,
        errors: [
          { step: "unbekannt", message: error instanceof Error ? error.message : String(error) },
        ],
      }));
      prompts.delete(id);
      db.update(runs)
        .set({
          status: result.status,
          found: result.found,
          downloaded: result.downloaded,
          skipped: result.skipped,
          errors: JSON.stringify(result.errors),
          log: JSON.stringify(log),
          finishedAt: iso(),
        })
        .where(eq(runs.id, id))
        .run();
      if (result.downloaded > 0) void processDueDeliveries();
    })().finally(() => running.delete(accountId));
    running.set(accountId, task);
    return getRun(id);
  }

  /** Antwort des Nutzers auf die offene Frage eines Abrufs. */
  function answerPrompt(runId: string, input: { promptId: string; code: string }) {
    const prompt = prompts.get(runId);
    if (!prompt || prompt.id !== input.promptId)
      throw new ServiceError(409, "Diese Frage ist nicht mehr offen");
    prompt.answer(input.code.trim());
    return getRun(runId);
  }

  function getRun(id: string) {
    const row = db.select().from(runs).where(eq(runs.id, id)).get();
    if (!row) throw new ServiceError(404, "Abruf nicht gefunden");
    return runView(row);
  }

  function listRuns(filter: { accountId?: string; limit?: number } = {}) {
    return db
      .select()
      .from(runs)
      .where(filter.accountId ? eq(runs.accountId, filter.accountId) : undefined)
      .orderBy(desc(runs.startedAt))
      .limit(filter.limit ?? 50)
      .all()
      .map(runView);
  }

  /** Wartet, bis alle laufenden Abrufe und Login-Fenster fertig sind (Tests, Herunterfahren). */
  async function idle() {
    await Promise.all(running.values());
    await Promise.all([...logins.values()].map((l) => l.done));
    await delivering;
  }

  // --- Rechnungen ------------------------------------------------------------------------------

  function invoiceView(row: typeof invoices.$inferSelect) {
    const { path: _path, ...rest } = row;
    const states = db
      .select({
        id: deliveries.id,
        webhookId: deliveries.webhookId,
        status: deliveries.status,
        attempts: deliveries.attempts,
        responseStatus: deliveries.responseStatus,
        lastError: deliveries.lastError,
      })
      .from(deliveries)
      .where(eq(deliveries.invoiceId, row.id))
      .all();
    return { ...rest, deliveries: states };
  }

  function listInvoices(filter: {
    recipeId?: string;
    accountId?: string;
    limit?: number;
    offset?: number;
  }) {
    const where = and(
      filter.recipeId ? eq(invoices.recipeId, filter.recipeId) : undefined,
      filter.accountId ? eq(invoices.accountId, filter.accountId) : undefined,
    );
    const limit = filter.limit ?? 100;
    const offset = filter.offset ?? 0;
    const data = db
      .select()
      .from(invoices)
      .where(where)
      .orderBy(desc(invoices.date), desc(invoices.fetchedAt))
      .limit(limit)
      .offset(offset)
      .all()
      .map(invoiceView);
    const total = db.select({ n: sql<number>`count(*)` }).from(invoices).where(where).get()?.n ?? 0;
    return { data, total, limit, offset };
  }

  function getInvoiceRow(id: string) {
    const row = db.select().from(invoices).where(eq(invoices.id, id)).get();
    if (!row) throw new ServiceError(404, "Rechnung nicht gefunden");
    return row;
  }

  function getInvoice(id: string) {
    return invoiceView(getInvoiceRow(id));
  }

  function fileName(row: typeof invoices.$inferSelect) {
    return `${safeName(row.recipeId)}_${row.date}_${safeName(row.invoiceId)}.${row.kind}`;
  }

  async function getInvoiceFile(id: string) {
    const row = getInvoiceRow(id);
    const bytes = new Uint8Array(await readFile(resolveInDataDir(dataDir, row.path)));
    return { bytes, kind: row.kind, filename: fileName(row) };
  }

  // --- Webhooks --------------------------------------------------------------------------------

  type WebhookInput = {
    name: string;
    url: string;
    headers?: Record<string, string>;
    fileField?: string;
    params?: Record<string, string>;
    enabled?: boolean;
  };

  function validateWebhook(input: Partial<WebhookInput>) {
    const texts = [
      input.url ?? "",
      ...Object.values(input.headers ?? {}),
      ...Object.values(input.params ?? {}),
    ];
    const unknown = [...new Set(texts.flatMap(unknownPlaceholders))];
    if (unknown.length > 0) {
      throw new ServiceError(
        400,
        `Unbekannte Platzhalter: ${unknown.map((u) => `{{${u}}}`).join(", ")}`,
      );
    }
    if (input.url !== undefined) {
      let parsed: URL;
      try {
        parsed = new URL(input.url.replace(/\{\{[^}]*\}\}/g, "x"));
      } catch {
        throw new ServiceError(400, "URL ist ungültig");
      }
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        throw new ServiceError(400, "URL muss mit http:// oder https:// beginnen");
      }
    }
  }

  async function webhookView(row: typeof webhooks.$inferSelect) {
    const headers = await cipher.decrypt(row.headersCiphertext);
    const counts = db
      .select({ status: deliveries.status, n: sql<number>`count(*)` })
      .from(deliveries)
      .where(eq(deliveries.webhookId, row.id))
      .groupBy(deliveries.status)
      .all();
    return {
      id: row.id,
      name: row.name,
      url: row.url,
      /** Header-Namen; die Werte (oft ein Token) gibt die API nie heraus. */
      headerNames: Object.keys(headers),
      fileField: row.fileField,
      params: JSON.parse(row.params) as Record<string, string>,
      enabled: row.enabled,
      createdAt: row.createdAt,
      deliveries: Object.fromEntries(counts.map((c) => [c.status, c.n])) as Record<string, number>,
    };
  }

  async function listWebhooks() {
    return Promise.all(
      db.select().from(webhooks).orderBy(asc(webhooks.name)).all().map(webhookView),
    );
  }

  async function getWebhook(id: string) {
    const row = db.select().from(webhooks).where(eq(webhooks.id, id)).get();
    if (!row) throw new ServiceError(404, "Webhook nicht gefunden");
    return webhookView(row);
  }

  async function createWebhook(input: WebhookInput) {
    validateWebhook(input);
    const id = crypto.randomUUID();
    db.insert(webhooks)
      .values({
        id,
        name: input.name,
        url: input.url,
        headersCiphertext: await cipher.encrypt(input.headers ?? {}),
        fileField: input.fileField || "file",
        params: JSON.stringify(input.params ?? {}),
        enabled: input.enabled ?? true,
      })
      .run();
    return getWebhook(id);
  }

  async function updateWebhook(id: string, input: Partial<WebhookInput>) {
    const row = db.select().from(webhooks).where(eq(webhooks.id, id)).get();
    if (!row) throw new ServiceError(404, "Webhook nicht gefunden");
    validateWebhook(input);
    const patch: Partial<typeof webhooks.$inferInsert> = {};
    if (input.name !== undefined) patch.name = input.name;
    if (input.url !== undefined) patch.url = input.url;
    if (input.fileField !== undefined) patch.fileField = input.fileField || "file";
    if (input.params !== undefined) patch.params = JSON.stringify(input.params);
    if (input.enabled !== undefined) patch.enabled = input.enabled;
    if (input.headers !== undefined) {
      // Ein leerer Wert behält den gespeicherten (die UI kennt ihn nicht); fehlende Namen entfallen
      const current = await cipher.decrypt(row.headersCiphertext);
      const next: Record<string, string> = {};
      for (const [k, v] of Object.entries(input.headers)) {
        const value = v || current[k];
        if (value) next[k] = value;
      }
      patch.headersCiphertext = await cipher.encrypt(next);
    }
    if (Object.keys(patch).length > 0)
      db.update(webhooks).set(patch).where(eq(webhooks.id, id)).run();
    return getWebhook(id);
  }

  function deleteWebhook(id: string) {
    const deleted = db
      .delete(webhooks)
      .where(eq(webhooks.id, id))
      .returning({ id: webhooks.id })
      .all();
    if (deleted.length === 0) throw new ServiceError(404, "Webhook nicht gefunden");
  }

  /** Neue Rechnung: eine Zustellung je eingeschaltetem Ziel. */
  function enqueueDeliveries(tx: Pick<Db, "select" | "insert">, invoiceRowId: string) {
    const targets = tx
      .select({ id: webhooks.id })
      .from(webhooks)
      .where(eq(webhooks.enabled, true))
      .all();
    for (const target of targets) {
      tx.insert(deliveries)
        .values({
          id: crypto.randomUUID(),
          webhookId: target.id,
          invoiceId: invoiceRowId,
          nextAttemptAt: iso(),
        })
        .onConflictDoNothing()
        .run();
    }
  }

  /** Schickt schon vorhandene Rechnungen an ein Ziel (etwa nach dem Anlegen). */
  function sendExisting(webhookId: string) {
    const target = db.select().from(webhooks).where(eq(webhooks.id, webhookId)).get();
    if (!target) throw new ServiceError(404, "Webhook nicht gefunden");
    const all = db.select({ id: invoices.id }).from(invoices).all();
    let queued = 0;
    for (const invoice of all) {
      const result = db
        .insert(deliveries)
        .values({ id: crypto.randomUUID(), webhookId, invoiceId: invoice.id, nextAttemptAt: iso() })
        .onConflictDoNothing()
        .returning({ id: deliveries.id })
        .all();
      queued += result.length;
    }
    void processDueDeliveries();
    return { queued };
  }

  function listDeliveries(filter: {
    webhookId?: string;
    invoiceId?: string;
    status?: string;
    limit?: number;
  }) {
    return db
      .select({
        id: deliveries.id,
        webhookId: deliveries.webhookId,
        invoiceId: deliveries.invoiceId,
        status: deliveries.status,
        attempts: deliveries.attempts,
        nextAttemptAt: deliveries.nextAttemptAt,
        responseStatus: deliveries.responseStatus,
        lastError: deliveries.lastError,
        createdAt: deliveries.createdAt,
        deliveredAt: deliveries.deliveredAt,
        recipeId: invoices.recipeId,
        externalInvoiceId: invoices.invoiceId,
        date: invoices.date,
      })
      .from(deliveries)
      .innerJoin(invoices, eq(invoices.id, deliveries.invoiceId))
      .where(
        and(
          filter.webhookId ? eq(deliveries.webhookId, filter.webhookId) : undefined,
          filter.invoiceId ? eq(deliveries.invoiceId, filter.invoiceId) : undefined,
          filter.status
            ? eq(deliveries.status, filter.status as "pending" | "sent" | "failed")
            : undefined,
        ),
      )
      .orderBy(desc(deliveries.createdAt))
      .limit(filter.limit ?? 100)
      .all();
  }

  /** Gescheiterte oder wartende Zustellung sofort erneut versuchen. */
  async function retryDelivery(id: string) {
    const row = db.select().from(deliveries).where(eq(deliveries.id, id)).get();
    if (!row) throw new ServiceError(404, "Zustellung nicht gefunden");
    if (row.status === "sent") throw new ServiceError(409, "Schon zugestellt");
    db.update(deliveries)
      .set({ status: "pending", nextAttemptAt: iso() })
      .where(eq(deliveries.id, id))
      .run();
    await processDueDeliveries();
    return listDeliveries({}).find((d) => d.id === id)!;
  }

  /** Arbeitet fällige Zustellungen ab; läuft höchstens einmal gleichzeitig. */
  function processDueDeliveries(): Promise<void> {
    if (delivering) return delivering.then(() => processDueDeliveries());
    delivering = (async () => {
      const due = db
        .select()
        .from(deliveries)
        .where(and(eq(deliveries.status, "pending"), lte(deliveries.nextAttemptAt, iso())))
        .orderBy(asc(deliveries.nextAttemptAt))
        .limit(50)
        .all();
      if (due.length === 0) return;
      const targetRows = db
        .select()
        .from(webhooks)
        .where(inArray(webhooks.id, [...new Set(due.map((d) => d.webhookId))]))
        .all();
      const targets = new Map<string, typeof webhooks.$inferSelect>(
        targetRows.map((t) => [t.id, t]),
      );
      for (const delivery of due) {
        const target = targets.get(delivery.webhookId);
        if (!target?.enabled) continue;
        const invoice = getInvoiceRow(delivery.invoiceId);
        const account = invoice.accountId
          ? db
              .select({ name: accounts.name })
              .from(accounts)
              .where(eq(accounts.id, invoice.accountId))
              .get()
          : undefined;
        const file = await getInvoiceFile(invoice.id);
        const values: PlaceholderValues = {
          recipe: invoice.recipeId,
          recipe_name: recipes.get(invoice.recipeId)?.recipe.name ?? invoice.recipeId,
          account: account?.name ?? "",
          invoice_id: invoice.invoiceId,
          date: invoice.date,
          title: invoice.title ?? "",
          filename: file.filename,
        };
        const result = await attemptDelivery(
          {
            url: target.url,
            headers: await cipher.decrypt(target.headersCiphertext),
            fileField: target.fileField,
            params: JSON.parse(target.params) as Record<string, string>,
          },
          file,
          values,
          { fetch: options.fetch },
        );
        const attempts = delivery.attempts + 1;
        if (result.outcome === "sent") {
          db.update(deliveries)
            .set({
              status: "sent",
              attempts,
              responseStatus: result.status,
              lastError: null,
              deliveredAt: iso(),
            })
            .where(eq(deliveries.id, delivery.id))
            .run();
          continue;
        }
        const delay = retryDelaysMs[attempts - 1];
        const giveUp = result.outcome === "failed" || delay === undefined;
        db.update(deliveries)
          .set({
            status: giveUp ? "failed" : "pending",
            attempts,
            responseStatus: result.status,
            lastError: result.error,
            nextAttemptAt: giveUp
              ? delivery.nextAttemptAt
              : new Date(now().getTime() + delay).toISOString(),
          })
          .where(eq(deliveries.id, delivery.id))
          .run();
      }
    })().finally(() => {
      delivering = null;
    });
    return delivering;
  }

  return {
    listRecipes,
    recipeErrors: options.recipeErrors ?? [],
    listAccounts,
    getAccount,
    createAccount,
    updateAccount,
    deleteAccount,
    forgetSession,
    importSession,
    getMailSettings,
    saveMailSettings,
    deleteMailSettings,
    testMail,
    startLogin,
    startRun,
    answerPrompt,
    getRun,
    listRuns,
    idle,
    listInvoices,
    getInvoice,
    getInvoiceFile,
    listWebhooks,
    getWebhook,
    createWebhook,
    updateWebhook,
    deleteWebhook,
    sendExisting,
    listDeliveries,
    retryDelivery,
    processDueDeliveries,
  };
}

function onlyAllowed(
  names: Set<string>,
  input: Record<string, string> | undefined,
): Record<string, string> {
  return Object.fromEntries(Object.entries(input ?? {}).filter(([k]) => names.has(k)));
}

function validateTotp(secrets: Record<string, string>) {
  const value = secrets[LOGIN_KEYS.totp];
  if (!value) return;
  try {
    parseTotpSecret(value);
  } catch {
    throw new ServiceError(
      400,
      "TOTP-Geheimnis ist ungültig (Base32 oder otpauth://-Link erwartet)",
    );
  }
}
