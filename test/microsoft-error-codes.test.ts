/**
 * Meldungen von „Mit Microsoft verbinden“ (#85) im Schema aus #80: Der Server liefert einen Code (`messageCode`), die
 * Oberfläche übersetzt ihn. Die deutsche Oberfläche zeigt denselben Satz wie die `message` des Servers. Nachgebauter
 * Endpunkt von Microsoft, erfundene Werte.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApi } from "../src/server/api.ts";
import { openDb } from "../src/server/db/index.ts";
import { mailboxAuthRefused } from "../src/server/mail.ts";
import { loadCipher } from "../src/server/secrets.ts";
import { createService } from "../src/server/service.ts";
import { errorText } from "../src/ui/errors.ts";
import { testDir, until } from "./helpers.ts";

const CLIENT_ID = "11111111-2222-3333-4444-555555555555";
const USER = "ich@outlook.com";

type Reply = Record<string, unknown>;

const granted = (access: string, refresh: string, expiresIn = 3600): Reply => ({
  token_type: "Bearer",
  expires_in: expiresIn,
  access_token: access,
  refresh_token: refresh,
});

/** Fehler, wie ihn die Oberfläche aus der Antwort der API baut (src/ui/api.ts) */
const asApiError = (error: { message: string }) =>
  Object.assign(new Error(error.message), error, { message: error.message });

async function setup() {
  const t = await testDir("microsoft-error-codes");
  const db = openDb(`${t.dir}/abgeholt.db`);
  const tokenReplies: Reply[] = [];
  let unreachable = false;
  let imapRefuses = false;
  const fakeFetch = (async (input: RequestInfo | URL) => {
    if (unreachable) throw new TypeError("fetch failed");
    const reply = (value: Reply) =>
      new Response(JSON.stringify(value), {
        status: value.error ? 400 : 200,
        headers: { "content-type": "application/json" },
      });
    if (String(input).endsWith("/devicecode")) {
      return reply({
        device_code: "dc-1",
        user_code: "ABCD-1234",
        verification_uri: "https://microsoft.com/devicelogin",
        expires_in: 900,
        interval: 0,
      });
    }
    return reply(tokenReplies.shift() ?? { error: "authorization_pending" });
  }) as typeof globalThis.fetch;
  const service = createService({
    db,
    dataDir: t.dir,
    recipes: new Map(),
    cipher: await loadCipher(t.dir),
    now: () => new Date("2026-12-05T10:00:00Z"),
    fetch: fakeFetch,
    testMailbox: async () => {
      // So meldet src/server/mail.ts eine abgelehnte Anmeldung am Postfach
      if (imapRefuses) throw mailboxAuthRefused();
      return { messages: 1 };
    },
  });
  const api = createApi(service);
  const call = async (method: string, path: string, body?: unknown) => {
    const response = await api.request(`http://localhost${path}`, {
      method,
      headers: body ? { "content-type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    return { status: response.status, json: text ? JSON.parse(text) : null };
  };
  /** Verbunden, das Access-Token läuft sofort ab: der nächste Test erneuert es */
  const connect = async () => {
    tokenReplies.push(granted("at-1", "rt-1", 0));
    await call("POST", "/settings/mail/microsoft", { user: USER, clientId: CLIENT_ID });
    const done = await until(
      async () => (await call("GET", "/settings/mail/microsoft")).json,
      (st) => st.status !== "pending",
    );
    expect(done.status).toBe("connected");
  };
  /** Fehler der API mit Code; die deutsche Oberfläche zeigt denselben Satz wie die Meldung des Servers */
  const failure = (response: { status: number; json: { error: { message: string } } }) => {
    expect(response.status).toBe(400);
    const error = response.json.error;
    expect(errorText(asApiError(error), "de")).toBe(error.message);
    return error as { message: string; messageCode?: string; detail?: string };
  };
  return {
    call,
    connect,
    failure,
    tokenReplies,
    unreachable: () => {
      unreachable = true;
    },
    imapRefuses: () => {
      imapRefuses = true;
    },
    async close() {
      await service.idle();
      db.$client.close();
      await t.cleanup();
    },
  };
}

describe("Mit Microsoft verbinden: Meldungen mit Code", () => {
  let s: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    s = await setup();
  });
  afterEach(() => s.close());

  it("ohne Client-ID, mit Passwort und vor dem Verbinden", async () => {
    const missing = s.failure(await s.call("POST", "/settings/mail/microsoft", { user: USER }));
    expect(missing.messageCode).toBe("microsoft_client_id_missing");
    const mailbox = { host: "outlook.office365.com", port: 993, user: USER };
    const password = s.failure(
      await s.call("PUT", "/settings/mail", { ...mailbox, password: "Kontopasswort" }),
    );
    expect(password.messageCode).toBe("microsoft_password_not_allowed");
    const early = s.failure(await s.call("PUT", "/settings/mail", mailbox));
    expect(early.messageCode).toBe("microsoft_connect_first");
  });

  it("Microsoft nicht erreichbar: der Fehler steht dahinter", async () => {
    s.unreachable();
    const error = s.failure(
      await s.call("POST", "/settings/mail/microsoft", { user: USER, clientId: CLIENT_ID }),
    );
    expect(error).toMatchObject({ messageCode: "microsoft_unreachable", detail: "TypeError" });
  });

  it("widerrufen, fehlende Zustimmung, App unbekannt, sonst abgelehnt", async () => {
    const cases: [Reply, string][] = [
      [{ error: "invalid_grant", error_codes: [70000] }, "microsoft_reconnect"],
      [{ error: "invalid_grant", error_codes: [65001] }, "microsoft_consent_missing"],
      [{ error: "unauthorized_client", error_codes: [7000218] }, "microsoft_app_unknown"],
      [{ error: "invalid_request", error_codes: [9000] }, "microsoft_refused"],
    ];
    let last: { detail?: string } = {};
    for (const [reply, code] of cases) {
      await s.connect();
      s.tokenReplies.push(reply);
      last = s.failure(await s.call("POST", "/settings/mail/test"));
      expect(last).toMatchObject({ messageCode: code });
    }
    // Was Microsoft sonst meldet, steht unverändert hinter dem übersetzten Satz
    expect(last.detail).toBe("invalid_request (AADSTS9000)");
  });

  it("Postfach lehnt das Token ab: eigener Code mit dem Hinweis auf IMAP bei Outlook.com", async () => {
    s.tokenReplies.push(granted("at-1", "rt-1"));
    await s.call("POST", "/settings/mail/microsoft", { user: USER, clientId: CLIENT_ID });
    await until(
      async () => (await s.call("GET", "/settings/mail/microsoft")).json,
      (st) => st.status !== "pending",
    );
    s.imapRefuses();
    const error = s.failure(await s.call("POST", "/settings/mail/test"));
    expect(error.messageCode).toBe("microsoft_mailbox_refused");
    expect(error.message).toMatch(/IMAP/);
    const english = errorText(asApiError(error), "en");
    expect(english).toMatch(/IMAP/);
    expect(english).not.toMatch(/Postfach/);
  });
});
