/**
 * „Mit Microsoft verbinden“ (#85): der Gerätecode-Ablauf im Hintergrund und das Access-Token für Postfach und
 * Versand. Der Gerätecode und die Tokens bleiben auf dem Server; die Oberfläche sieht nur den Code zum Eintippen, den
 * Link und den Stand. Teil von createService (../service.ts).
 */

import { mailPresets } from "../mail.ts";
import {
  DEFAULT_TENANT,
  type DeviceCode,
  type FailureReason,
  MICROSOFT_CLIENT_ID,
  type MicrosoftApp,
  MicrosoftError,
  pollDeviceCode,
  refreshTokens,
  requestDeviceCode,
  type Tokens,
} from "../microsoft.ts";
import { type Ctx, ServiceError } from "./context.ts";
import type { ServiceErrorCode } from "./error-codes.ts";
import { loadMailSettings, type StoredMail, updateMailSettings } from "./mail-store.ts";

/** Stand des Verbindens für die Oberfläche */
export type MicrosoftStatus = "idle" | "pending" | "connected" | "declined" | "expired" | "failed";

export interface MicrosoftFlow {
  status: MicrosoftStatus;
  userCode: string;
  verificationUri: string;
  user: string;
  /** Bei „failed“: consent (Zustimmung fehlt), client (App falsch eingerichtet) oder null */
  reason: "consent" | "client" | null;
  message: string | null;
  /** Bei „failed“: Code der Meldung (#80), die Oberfläche übersetzt ihn; `detail` ist Microsofts Antwort */
  messageCode: ServiceErrorCode | null;
  detail: string | null;
  cancelled: boolean;
  /** Ordner des gespeicherten Postfachs beim Start; nur für saveConnection, geht nicht nach außen */
  savedFolder: string | null;
}

export interface MicrosoftInput {
  user: string;
  folder?: string;
  clientId?: string;
  tenant?: string;
}

/** Code der Meldung je Grund (#80); was Microsoft sonst ablehnt, ist „microsoft_refused“ mit der Antwort dahinter */
const ERROR_CODES: Partial<Record<FailureReason, ServiceErrorCode>> = {
  revoked: "microsoft_reconnect",
  consent: "microsoft_consent_missing",
  client: "microsoft_app_unknown",
  unreachable: "microsoft_unreachable",
  no_token: "microsoft_no_token",
};

/** Fehler beim Gerätecode oder bei der Erneuerung als Meldung mit Code */
function microsoftServiceError(error: unknown): ServiceError {
  if (!(error instanceof MicrosoftError)) {
    const detail = error instanceof Error ? error.message : String(error);
    return new ServiceError(
      400,
      "microsoft_refused",
      `Microsoft hat die Anmeldung abgelehnt: ${detail}`,
      {
        detail,
      },
    );
  }
  return new ServiceError(400, ERROR_CODES[error.reason] ?? "microsoft_refused", error.message, {
    ...(error.detail ? { detail: error.detail } : {}),
  });
}

/** So lange vor dem Ablauf holt Abgeholt ein neues Access-Token (ein Abruf wartet bis zu einigen Minuten auf Codes) */
const RENEW_BEFORE_MS = 5 * 60_000;

const fetcher = (c: Ctx) => c.options.fetch ?? fetch;
const expiresAt = (c: Ctx, tokens: Tokens) =>
  new Date(c.now().getTime() + tokens.expiresIn * 1000).toISOString();

/** Startet das Verbinden: Gerätecode bei Microsoft holen, im Hintergrund auf die Bestätigung warten */
export async function startMicrosoft(c: Ctx, input: MicrosoftInput) {
  const app: MicrosoftApp = {
    clientId: input.clientId?.trim() || MICROSOFT_CLIENT_ID,
    tenant: input.tenant?.trim() || DEFAULT_TENANT,
  };
  if (!app.clientId) {
    throw new ServiceError(
      400,
      "microsoft_client_id_missing",
      "Abgeholt bringt noch keine Client-ID für Microsoft mit: Trag unter „Eigene App bei Microsoft“ die Client-ID deiner App ein",
    );
  }
  cancelMicrosoft(c);
  // Vor dem Warten auf Microsoft gemerkt: Entfernen oder Speichern eines anderen Postfachs bricht auch diesen Start ab
  const generation = c.state.microsoftGeneration;
  const savedFolder = (await loadMailSettings(c))?.folder ?? null;
  let code: DeviceCode;
  try {
    code = await requestDeviceCode(fetcher(c), app);
  } catch (error) {
    throw microsoftServiceError(error);
  }
  const flow: MicrosoftFlow = {
    status: "pending",
    userCode: code.userCode,
    verificationUri: code.verificationUri,
    user: input.user.trim(),
    reason: null,
    message: null,
    messageCode: null,
    detail: null,
    cancelled: generation !== c.state.microsoftGeneration,
    savedFolder,
  };
  // Abgebrochen, während der Gerätecode geholt wurde: nicht warten, der Stand bleibt „idle“
  if (!flow.cancelled) {
    c.state.microsoft = flow;
    void waitForConfirmation(c, flow, app, code, input);
  }
  return {
    userCode: code.userCode,
    verificationUri: code.verificationUri,
    expiresIn: code.expiresIn,
  };
}

/** Fragt im Takt von Microsoft nach, bis bestätigt, abgelehnt, abgelaufen oder abgebrochen ist */
async function waitForConfirmation(
  c: Ctx,
  flow: MicrosoftFlow,
  app: MicrosoftApp,
  code: DeviceCode,
  input: MicrosoftInput,
) {
  let interval = Math.max(0, code.interval);
  // Echte Uhr, nicht c.now: Tests halten c.now fest
  const deadline = Date.now() + code.expiresIn * 1000;
  while (!flow.cancelled) {
    await new Promise((r) => setTimeout(r, interval * 1000));
    if (flow.cancelled) return;
    if (Date.now() > deadline) {
      Object.assign(flow, { status: "expired", message: "Der Code ist abgelaufen" });
      return;
    }
    try {
      const tokens = await pollDeviceCode(fetcher(c), app, code.deviceCode);
      if (flow.cancelled) return;
      await saveConnection(c, flow, input, app, tokens);
      flow.status = "connected";
      return;
    } catch (error) {
      if (flow.cancelled) return;
      if (error instanceof MicrosoftError && error.reason === "pending") continue;
      if (error instanceof MicrosoftError && error.reason === "slow_down") {
        // RFC 8628, Abschnitt 3.5: bei slow_down das Intervall um 5 Sekunden verlängern
        interval += 5;
        continue;
      }
      finishFailed(flow, error);
      return;
    }
  }
}

function finishFailed(flow: MicrosoftFlow, error: unknown) {
  const reason = error instanceof MicrosoftError ? error.reason : "other";
  flow.message = (error as Error).message;
  if (reason === "declined" || reason === "expired") flow.status = reason;
  else {
    flow.status = "failed";
    flow.reason = reason === "consent" || reason === "client" ? reason : null;
    flow.messageCode = ERROR_CODES[reason] ?? "microsoft_refused";
    flow.detail =
      error instanceof MicrosoftError ? (error.detail ?? null) : (error as Error).message;
  }
}

/** Das verbundene Konto als Postfach speichern; ein früheres Postfach (auch mit Passwort) wird ersetzt */
async function saveConnection(
  c: Ctx,
  flow: MicrosoftFlow,
  input: MicrosoftInput,
  app: MicrosoftApp,
  tokens: Tokens,
) {
  // Abgebrochen (auch durch „Postfach entfernen“): nichts speichern
  await updateMailSettings(c, (current) =>
    flow.cancelled
      ? null
      : {
          host: mailPresets.microsoft.host,
          port: mailPresets.microsoft.port,
          user: input.user.trim(),
          password: "",
          // Der Ordner aus dem Formular, außer jemand hat seit dem Start einen anderen gespeichert: dann gilt der
          folder:
            current?.microsoft && current.folder !== flow.savedFolder
              ? current.folder
              : input.folder?.trim() || current?.folder || "INBOX",
          microsoft: {
            clientId: input.clientId?.trim() ?? "",
            tenant: app.tenant,
            refreshToken: tokens.refreshToken ?? "",
            accessToken: tokens.accessToken,
            accessExpires: expiresAt(c, tokens),
            needsReconnect: false,
          },
        },
  );
}

export function getMicrosoftStatus(c: Ctx) {
  const flow = c.state.microsoft;
  if (!flow) {
    return {
      status: "idle" as const,
      userCode: null,
      verificationUri: null,
      user: null,
      reason: null,
      message: null,
      messageCode: null,
      detail: null,
    };
  }
  const { status, userCode, verificationUri, user, reason, message, messageCode, detail } = flow;
  return { status, userCode, verificationUri, user, reason, message, messageCode, detail };
}

/** Bricht ein laufendes Verbinden ab; danach fragt Abgeholt Microsoft nicht mehr */
export function cancelMicrosoft(c: Ctx) {
  c.state.microsoftGeneration += 1;
  if (c.state.microsoft) c.state.microsoft.cancelled = true;
  c.state.microsoft = null;
}

/**
 * Access-Token eines verbundenen Kontos, bei Bedarf über den Refresh-Token erneuert. Lehnt Microsoft den Refresh-Token
 * ab (abgelaufen, widerrufen, Zustimmung entzogen), merkt sich Abgeholt das, damit die Oberfläche „erneut verbinden“
 * anbietet, und wirft eine verständliche Meldung.
 */
export async function microsoftAccessToken(c: Ctx, stored: StoredMail): Promise<string> {
  const ms = stored.microsoft;
  if (!ms)
    throw new ServiceError(
      400,
      "microsoft_not_connected",
      "Das Postfach ist nicht mit Microsoft verbunden",
    );
  if (ms.accessToken && Date.parse(ms.accessExpires) - RENEW_BEFORE_MS > c.now().getTime()) {
    return ms.accessToken;
  }
  // Mehrere gleichzeitige Nutzer (Abruf, Zustellung, Test) teilen sich eine Erneuerung, aber nur für dieselbe
  // Verbindung (derselbe Refresh-Token): nach einem neuen Verbinden bekommt niemand das Token der alten
  const running = c.state.refreshing;
  if (running?.refreshToken === ms.refreshToken) return running.done;
  const done = renew(c, ms).finally(() => {
    if (c.state.refreshing?.done === done) c.state.refreshing = null;
  });
  c.state.refreshing = { refreshToken: ms.refreshToken, done };
  return done;
}

async function renew(c: Ctx, ms: NonNullable<StoredMail["microsoft"]>) {
  const app = { clientId: ms.clientId || MICROSOFT_CLIENT_ID, tenant: ms.tenant || DEFAULT_TENANT };
  let tokens: Tokens;
  try {
    tokens = await refreshTokens(fetcher(c), app, ms.refreshToken);
  } catch (error) {
    if (
      error instanceof MicrosoftError &&
      ["revoked", "consent", "client"].includes(error.reason)
    ) {
      await updateLogin(c, ms.refreshToken, { needsReconnect: true });
    }
    throw microsoftServiceError(error);
  }
  await updateLogin(c, ms.refreshToken, {
    accessToken: tokens.accessToken,
    // Ein neuer Refresh-Token ersetzt den alten; ohne neuen bleibt der bisherige
    ...(tokens.refreshToken ? { refreshToken: tokens.refreshToken } : {}),
    accessExpires: expiresAt(c, tokens),
    needsReconnect: false,
  });
  return tokens.accessToken;
}

/**
 * Ändert die Anmeldung im gerade gespeicherten Postfach (frisch gelesen, damit eine Änderung am Ordner bleibt), aber
 * nur, wenn es noch die Verbindung ist, für die die Erneuerung lief (`refreshToken`): Wurde das Konto inzwischen neu
 * verbunden oder das Postfach entfernt, schreibt eine ältere Erneuerung nichts.
 */
async function updateLogin(
  c: Ctx,
  refreshToken: string,
  patch: Partial<NonNullable<StoredMail["microsoft"]>>,
) {
  await updateMailSettings(c, (latest) =>
    latest?.microsoft?.refreshToken === refreshToken
      ? { ...latest, microsoft: { ...latest.microsoft, ...patch } }
      : null,
  );
}
