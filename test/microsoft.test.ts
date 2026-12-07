/**
 * Postfach und Versand mit „Mit Microsoft verbinden“ (#85): Gerätecode nach RFC 8628 gegen einen nachgebauten
 * Endpunkt von Microsoft (login.microsoftonline.com), Tokens nur verschlüsselt und nie über API, MCP oder Protokoll,
 * ein neuer Refresh-Token ersetzt den alten, verständliche Meldungen bei Widerruf und fehlender Zustimmung.
 * Quellen: learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-device-code,
 * learn.microsoft.com/en-us/entra/identity-platform/reference-error-codes und
 * learn.microsoft.com/en-us/exchange/client-developer/legacy-protocols/how-to-authenticate-an-imap-pop-smtp-application-by-using-oauth
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { defineApiRecipe } from "../src/recipe/contract.ts";
import { createApi } from "../src/server/api.ts";
import { createApp } from "../src/server/app.ts";
import { openDb } from "../src/server/db/index.ts";
import { settings } from "../src/server/db/schema.ts";
import type { MailSettings } from "../src/server/mail.ts";
import { imapClientOptions, microsoftSmtpServer } from "../src/server/mail.ts";
import { loadCipher } from "../src/server/secrets.ts";
import { createService } from "../src/server/service.ts";
import { type SmtpSettings, sendMail, smtpTransportOptions } from "../src/server/smtp.ts";
import type { MailPreset } from "../src/ui/api.ts";
import { presetOf } from "../src/ui/smtp-form.ts";
import { testDir, until } from "./helpers.ts";
import { startSmtpServer } from "./smtp-server.ts";

const CLIENT_ID = "11111111-2222-3333-4444-555555555555";
const SCOPE =
  "https://outlook.office.com/IMAP.AccessAsUser.All https://outlook.office.com/SMTP.Send offline_access";
const USER = "ich@outlook.com";
/** Alle Tokens der Tests; keiner darf in einer Antwort, im Protokoll oder unverschlüsselt in der Datenbank stehen */
const TOKENS = ["at-1-Geheim", "rt-1-Geheim", "at-2-Geheim", "rt-2-Geheim", "at-3-Geheim"];
const DEVICE_CODE = "dc-Geheim-0815";

type Reply = Record<string, unknown>;

/** Nachgebauter Endpunkt von Microsoft: devicecode und token, die Antworten auf token der Reihe nach */
function fakeMicrosoft() {
  const calls: { url: string; body: URLSearchParams }[] = [];
  const tokenReplies: Reply[] = [];
  const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = new URLSearchParams(String(init?.body ?? ""));
    calls.push({ url, body });
    const reply = (value: Reply, status = 200) =>
      new Response(JSON.stringify(value), {
        status,
        headers: { "content-type": "application/json" },
      });
    if (url.endsWith("/oauth2/v2.0/devicecode")) {
      return reply({
        device_code: DEVICE_CODE,
        user_code: "ABCD-1234",
        verification_uri: "https://microsoft.com/devicelogin",
        expires_in: 900,
        interval: 0,
        message: "To sign in, use a web browser …",
      });
    }
    if (url.endsWith("/oauth2/v2.0/token")) {
      const next = tokenReplies.shift() ?? { error: "authorization_pending" };
      return reply(next, next.error ? 400 : 200);
    }
    throw new Error(`Unerwarteter Aufruf: ${url}`);
  }) as typeof globalThis.fetch;
  return {
    fetch: fakeFetch,
    calls,
    tokenReplies,
    tokenCalls: () => calls.filter((c) => c.url.endsWith("/token")),
  };
}

const granted = (access: string, refresh?: string, expiresIn = 3600): Reply => ({
  token_type: "Bearer",
  scope: SCOPE,
  expires_in: expiresIn,
  access_token: access,
  ...(refresh ? { refresh_token: refresh } : {}),
});

/** Alles, was die Konsole während der Tests bekommt (Protokoll) */
const consoleOutput: string[] = [];
for (const level of ["log", "info", "warn", "error", "debug"] as const) {
  const original = console[level];
  vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
    consoleOutput.push(
      args.map((a) => (a instanceof Error ? `${a.message} ${a.stack}` : String(a))).join(" "),
    );
    original(...args);
  });
}

const now = new Date("2026-12-05T10:00:00Z");
const pdf = (text: string) => new TextEncoder().encode(`%PDF-1.4 ${text}`);

const mailRecipe = defineApiRecipe({
  id: "mailcode",
  name: "Mailcode",
  version: "1.0.0",
  async listInvoices({ mail, step }) {
    const code = await step("Code aus der Mail", () =>
      mail.code({ from: "portal.example", label: "Code aus der E-Mail" }),
    );
    return [{ id: `R-${code}`, date: "2026-12-01" }];
  },
  async download() {
    return { bytes: pdf("x") };
  },
});

async function setup() {
  const t = await testDir("microsoft");
  const db = openDb(`${t.dir}/abgeholt.db`);
  const ms = fakeMicrosoft();
  const mailboxLogins: MailSettings[] = [];
  const smtpLogins: SmtpSettings[] = [];
  const service = createService({
    db,
    dataDir: t.dir,
    recipes: new Map([["mailcode", { recipe: mailRecipe, readme: null }]]),
    cipher: await loadCipher(t.dir),
    now: () => now,
    fetch: ms.fetch,
    testMailbox: async (s) => {
      mailboxLogins.push(s);
      return { messages: 3 };
    },
    mailSource: (s) => async () => {
      mailboxLogins.push(s);
      return [
        {
          from: "Portal <noreply@portal.example>",
          subject: "Code",
          date: now,
          text: "Code: 731942",
        },
      ];
    },
    sendMail: async (s) => {
      smtpLogins.push(s);
      return { ok: true };
    },
  });
  const api = createApi(service);
  /** Jede Antwort der API, für die Prüfung, dass kein Token darin steht */
  const responses: string[] = [];
  const call = async (method: string, path: string, body?: unknown) => {
    const response = await api.request(`http://localhost${path}`, {
      method,
      headers: body ? { "content-type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    responses.push(text);
    return { status: response.status, json: text ? JSON.parse(text) : null };
  };
  /** Verbinden bis „verbunden“; die Antworten auf token liegen schon bereit */
  const connect = async (user = USER) => {
    const started = await call("POST", "/settings/mail/microsoft", { user, clientId: CLIENT_ID });
    expect(started.status).toBe(200);
    return until(
      async () => (await call("GET", "/settings/mail/microsoft")).json,
      (s) => s.status !== "pending",
    );
  };
  return {
    t,
    db,
    ms,
    service,
    call,
    connect,
    responses,
    mailboxLogins,
    smtpLogins,
    async close() {
      await service.idle();
      db.$client.close();
      await t.cleanup();
    },
  };
}

const expectNoSecret = (text: string) => {
  for (const secret of [...TOKENS, DEVICE_CODE]) expect(text).not.toContain(secret);
};

describe("Mit Microsoft verbinden", () => {
  let s: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    s = await setup();
    return () => s.close();
  });

  it("Microsoft ist eine Vorlage; ohne mitgelieferte Client-ID braucht es eine eigene", async () => {
    const mail = await s.call("GET", "/settings/mail");
    expect(mail.json.presets.microsoft).toEqual({
      host: "outlook.office365.com",
      port: 993,
      smtp: { host: "smtp-mail.outlook.com", port: 587 },
    });
    // Die Konstante der Speicherstadt ist noch leer (Platzhalter)
    expect(mail.json.microsoft).toEqual({ builtInClientId: false });
    const missing = await s.call("POST", "/settings/mail/microsoft", { user: USER });
    expect(missing.status).toBe(400);
    expect(missing.json.error.message).toMatch(/Client-ID/);
    expect(s.ms.calls).toHaveLength(0);
  });

  it("nimmt nur eine Client-ID als GUID und einen Mandanten ohne Pfadzeichen", async () => {
    for (const body of [
      { user: USER, clientId: "keine-guid" },
      { user: USER, clientId: CLIENT_ID, tenant: "common/../x" },
      { user: USER, clientId: CLIENT_ID, tenant: "a?b=c" },
      { user: "keine Adresse", clientId: CLIENT_ID },
    ]) {
      expect((await s.call("POST", "/settings/mail/microsoft", body)).status).toBe(400);
    }
    expect(s.ms.calls).toHaveLength(0);
  });

  it("zeigt Code und Link, nach der Bestätigung ist das Konto verbunden; Tokens nirgends lesbar", async () => {
    s.ms.tokenReplies.push(
      { error: "authorization_pending", error_codes: [70016] },
      { error: "authorization_pending", error_codes: [70016] },
      granted("at-1-Geheim", "rt-1-Geheim"),
    );
    const started = await s.call("POST", "/settings/mail/microsoft", {
      user: USER,
      clientId: CLIENT_ID,
    });
    expect(started.json).toMatchObject({
      userCode: "ABCD-1234",
      verificationUri: "https://microsoft.com/devicelogin",
    });
    const status = await until(
      async () => (await s.call("GET", "/settings/mail/microsoft")).json,
      (v) => v.status !== "pending",
    );
    expect(status).toMatchObject({ status: "connected", user: USER });

    const [device, ...tokens] = s.ms.calls;
    expect(device!.url).toBe("https://login.microsoftonline.com/common/oauth2/v2.0/devicecode");
    expect(Object.fromEntries(device!.body)).toEqual({ client_id: CLIENT_ID, scope: SCOPE });
    expect(tokens).toHaveLength(3);
    expect(tokens[0]!.url).toBe("https://login.microsoftonline.com/common/oauth2/v2.0/token");
    expect(Object.fromEntries(tokens[0]!.body)).toEqual({
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      client_id: CLIENT_ID,
      device_code: DEVICE_CODE,
    });

    expect((await s.call("GET", "/settings/mail")).json.data).toEqual({
      host: "outlook.office365.com",
      port: 993,
      user: USER,
      folder: "INBOX",
      hasPassword: false,
      microsoft: { clientId: CLIENT_ID, tenant: "common", needsReconnect: false },
    });

    // Nur verschlüsselt: weder in der Zeile noch irgendwo in der Datei der Datenbank
    const row = s.db.select().from(settings).all();
    expectNoSecret(JSON.stringify(row));
    s.db.$client.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    expectNoSecret((await readFile(join(s.t.dir, "abgeholt.db"))).toString("latin1"));
    for (const response of s.responses) expectNoSecret(response);
  });

  it("nimmt einen eigenen Mandanten für Anmeldung und Token", async () => {
    s.ms.tokenReplies.push(granted("at-1-Geheim", "rt-1-Geheim"));
    await s.call("POST", "/settings/mail/microsoft", {
      user: "ich@firma.example",
      clientId: CLIENT_ID,
      tenant: "firma.onmicrosoft.com",
    });
    await until(
      async () => (await s.call("GET", "/settings/mail/microsoft")).json.status,
      (v) => v === "connected",
    );
    expect(s.ms.calls.map((c) => c.url)).toEqual([
      "https://login.microsoftonline.com/firma.onmicrosoft.com/oauth2/v2.0/devicecode",
      "https://login.microsoftonline.com/firma.onmicrosoft.com/oauth2/v2.0/token",
    ]);
    expect((await s.call("GET", "/settings/mail")).json.data.microsoft.tenant).toBe(
      "firma.onmicrosoft.com",
    );
  });

  it("Postfach testen und Einmalcodes lesen mit dem Access-Token statt eines Passworts", async () => {
    s.ms.tokenReplies.push(granted("at-1-Geheim", "rt-1-Geheim"));
    expect((await s.connect()).status).toBe("connected");
    expect((await s.call("POST", "/settings/mail/test")).json).toEqual({ messages: 3 });
    const account = await s.service.createAccount({ recipeId: "mailcode", name: "A" });
    const run = await s.service.startRun(account.id, { since: "2026-01-01" });
    await s.service.idle();
    expect(s.service.getRun(run.id).status).toBe("ok");
    expect(s.mailboxLogins).toHaveLength(2);
    for (const login of s.mailboxLogins) {
      expect(login).toMatchObject({
        host: "outlook.office365.com",
        port: 993,
        user: USER,
        password: "",
        accessToken: "at-1-Geheim",
      });
    }
    expectNoSecret(JSON.stringify(s.service.getRun(run.id)));
    // Gültiges Access-Token: kein weiterer Aufruf bei Microsoft
    expect(s.ms.tokenCalls()).toHaveLength(1);
  });

  it("Versand über dasselbe Konto, ohne neu zu verbinden", async () => {
    s.ms.tokenReplies.push(granted("at-1-Geheim", "rt-1-Geheim"));
    await s.connect();
    expect((await s.call("PUT", "/settings/smtp", { source: "mailbox" })).json).toEqual({
      source: "mailbox",
      host: "smtp-mail.outlook.com",
      port: 587,
      user: USER,
      hasPassword: false,
      serverFromMailbox: true,
    });
    expect((await s.call("POST", "/settings/smtp/test")).json).toEqual({ to: USER });
    expect(s.smtpLogins).toEqual([
      {
        host: "smtp-mail.outlook.com",
        port: 587,
        user: USER,
        password: "",
        accessToken: "at-1-Geheim",
      },
    ]);
    expect(s.ms.calls.filter((c) => c.url.endsWith("/devicecode"))).toHaveLength(1);
  });

  it("abgelaufenes Access-Token: holt ein neues, ein neuer Refresh-Token ersetzt den alten", async () => {
    s.ms.tokenReplies.push(granted("at-1-Geheim", "rt-1-Geheim", 0));
    await s.connect();
    s.ms.tokenReplies.push(granted("at-2-Geheim", "rt-2-Geheim", 0));
    await s.call("POST", "/settings/mail/test");
    // Ohne neuen Refresh-Token in der Antwort bleibt der zuletzt erhaltene
    s.ms.tokenReplies.push(granted("at-3-Geheim", undefined, 0));
    await s.call("POST", "/settings/mail/test");
    s.ms.tokenReplies.push(granted("at-3-Geheim", undefined, 3600));
    await s.call("POST", "/settings/mail/test");

    const refreshes = s.ms.tokenCalls().slice(1);
    expect(refreshes.map((c) => Object.fromEntries(c.body))).toEqual([
      {
        grant_type: "refresh_token",
        client_id: CLIENT_ID,
        refresh_token: "rt-1-Geheim",
        scope: SCOPE,
      },
      {
        grant_type: "refresh_token",
        client_id: CLIENT_ID,
        refresh_token: "rt-2-Geheim",
        scope: SCOPE,
      },
      {
        grant_type: "refresh_token",
        client_id: CLIENT_ID,
        refresh_token: "rt-2-Geheim",
        scope: SCOPE,
      },
    ]);
    expect(s.mailboxLogins.map((l) => l.accessToken)).toEqual([
      "at-2-Geheim",
      "at-3-Geheim",
      "at-3-Geheim",
    ]);
    // Auch nach dem Erneuern nur verschlüsselt
    expectNoSecret(JSON.stringify(s.db.select().from(settings).all()));
  });

  it("widerrufene Verbindung: verständliche Meldung und erneut verbinden", async () => {
    s.ms.tokenReplies.push(granted("at-1-Geheim", "rt-1-Geheim", 0));
    await s.connect();
    s.ms.tokenReplies.push({
      error: "invalid_grant",
      error_description: "AADSTS70000: The provided grant has expired due to it being revoked …",
      error_codes: [70000],
    });
    const test = await s.call("POST", "/settings/mail/test");
    expect(test.status).toBe(400);
    expect(test.json.error.message).toMatch(/gilt nicht mehr/);
    expect(test.json.error.message).toMatch(/erneut/);
    expect((await s.call("GET", "/settings/mail")).json.data.microsoft.needsReconnect).toBe(true);

    // Auch der Versand sagt es, statt nach Benutzer und Passwort zu fragen
    await s.call("PUT", "/settings/smtp", { source: "mailbox" });
    s.ms.tokenReplies.push({ error: "invalid_grant", error_codes: [70000] });
    const smtp = await s.call("POST", "/settings/smtp/test");
    expect(smtp.json.error.message).toMatch(/gilt nicht mehr/);
    expect(s.smtpLogins).toHaveLength(0);

    // Erneut verbinden: danach wieder gültig, mit den neuen Tokens
    s.ms.tokenReplies.push(granted("at-2-Geheim", "rt-2-Geheim"));
    expect((await s.connect()).status).toBe("connected");
    expect((await s.call("GET", "/settings/mail")).json.data.microsoft.needsReconnect).toBe(false);
    expect((await s.call("POST", "/settings/mail/test")).status).toBe(200);
    expect(s.mailboxLogins.at(-1)?.accessToken).toBe("at-2-Geheim");
  });

  it("fehlende Zustimmung (AADSTS65001, 90094, 90095): Administrator fragen", async () => {
    for (const code of [65001, 90094, 90095]) {
      s.ms.tokenReplies.push({
        error: "invalid_grant",
        error_description: `AADSTS${code}: …`,
        error_codes: [code],
      });
      const status = await s.connect();
      expect(status).toMatchObject({ status: "failed", reason: "consent" });
      expect(status.message).toMatch(/Zustimmung/);
      expect(status.message).toMatch(/Administrator/);
    }
    expect((await s.call("GET", "/settings/mail")).json.data).toBeNull();
  });

  it("abgelehnt, abgelaufen oder abgebrochen: kein Postfach gespeichert", async () => {
    s.ms.tokenReplies.push({ error: "authorization_declined", error_codes: [70000] });
    expect((await s.connect()).status).toBe("declined");
    s.ms.tokenReplies.push({ error: "expired_token", error_codes: [70019] });
    expect((await s.connect()).status).toBe("expired");
    // Abbrechen: Microsoft bekommt danach keine Anfrage mehr
    await s.call("POST", "/settings/mail/microsoft", { user: USER, clientId: CLIENT_ID });
    expect((await s.call("DELETE", "/settings/mail/microsoft")).status).toBe(204);
    const before = s.ms.tokenCalls().length;
    await new Promise((r) => setTimeout(r, 50));
    expect(s.ms.tokenCalls().length).toBeLessThanOrEqual(before + 1);
    expect((await s.call("GET", "/settings/mail/microsoft")).json.status).toBe("idle");
    expect((await s.call("GET", "/settings/mail")).json.data).toBeNull();
  });

  it("bei Microsoft kein Passwort; Ordner ändern behält die Verbindung", async () => {
    const withPassword = await s.call("PUT", "/settings/mail", {
      host: "outlook.office365.com",
      port: 993,
      user: USER,
      password: "Kontopasswort",
    });
    expect(withPassword.status).toBe(400);
    expect(withPassword.json.error.message).toMatch(/Mit Microsoft verbinden/);

    s.ms.tokenReplies.push(granted("at-1-Geheim", "rt-1-Geheim"));
    await s.connect();
    const saved = await s.call("PUT", "/settings/mail", {
      host: "outlook.office365.com",
      port: 993,
      user: USER,
      folder: "Codes",
    });
    expect(saved.json).toMatchObject({ folder: "Codes", microsoft: { needsReconnect: false } });
    await s.call("POST", "/settings/mail/test");
    expect(s.mailboxLogins.at(-1)).toMatchObject({ folder: "Codes", accessToken: "at-1-Geheim" });
  });

  it("Gmail mit App-Passwort wie vorher; der Wechsel weg von Microsoft verwirft die Tokens", async () => {
    s.ms.tokenReplies.push(granted("at-1-Geheim", "rt-1-Geheim"));
    await s.connect();
    // Ohne Passwort kein Wechsel zu Gmail: die Tokens sind kein Passwort
    expect(
      (
        await s.call("PUT", "/settings/mail", {
          host: "imap.gmail.com",
          port: 993,
          user: "a@gmail.com",
        })
      ).status,
    ).toBe(400);
    const gmail = await s.call("PUT", "/settings/mail", {
      host: "imap.gmail.com",
      port: 993,
      user: "a@gmail.com",
      password: "app-passwort",
    });
    expect(gmail.json).toEqual({
      host: "imap.gmail.com",
      port: 993,
      user: "a@gmail.com",
      folder: "INBOX",
      hasPassword: true,
    });
    await s.call("POST", "/settings/mail/test");
    expect(s.mailboxLogins.at(-1)).toEqual({
      host: "imap.gmail.com",
      port: 993,
      user: "a@gmail.com",
      password: "app-passwort",
      folder: "INBOX",
    });
    const cipher = await loadCipher(s.t.dir);
    const row = s.db
      .select()
      .from(settings)
      .all()
      .find((r) => r.key === "mail")!;
    expect(Object.keys(await cipher.decrypt(row.valueCiphertext)).sort()).toEqual(
      ["folder", "host", "password", "port", "user"].sort(),
    );
  });
});

describe("XOAUTH2 auf der Leitung", () => {
  it("SMTP: nodemailer schickt user und Bearer-Token (XOAUTH2), kein Passwort", async () => {
    const smtp = await startSmtpServer();
    try {
      const result = await sendMail(
        {
          host: "127.0.0.1",
          port: smtp.port,
          user: USER,
          password: "",
          accessToken: "at-1-Geheim",
        },
        { from: USER, to: USER, subject: "Test", text: "x" },
        { plain: true },
      );
      expect(result).toEqual({ ok: true });
      expect(smtp.logins).toEqual([{ user: USER, password: "", token: "at-1-Geheim" }]);
    } finally {
      await smtp.close();
    }
  });

  it("SMTP: abgelehntes Token erklärt das erneute Verbinden statt Benutzer und Passwort", async () => {
    const smtp = await startSmtpServer();
    smtp.replies.auth = "535 5.7.3 Authentication unsuccessful";
    try {
      const result = await sendMail(
        {
          host: "127.0.0.1",
          port: smtp.port,
          user: USER,
          password: "",
          accessToken: "at-1-Geheim",
        },
        { from: USER, to: USER, subject: "Test", text: "x" },
        { plain: true },
      );
      expect(result.ok).toBe(false);
      const error = result.ok ? "" : result.error;
      expect(error).toMatch(/Microsoft/);
      expect(error).toMatch(/erneut verbinden/);
      expect(error).not.toMatch(/Passwort wurden abgelehnt/);
      expectNoSecret(error);
    } finally {
      await smtp.close();
    }
  });

  it("IMAP und SMTP: mit Access-Token über @speicherstadt/mail per OAuth, ohne Passwort", () => {
    const token = "at-1-Geheim";
    const imap = imapClientOptions({
      host: "outlook.office365.com",
      port: 993,
      user: USER,
      password: "",
      folder: "INBOX",
      accessToken: token,
    });
    // imapflow meldet sich mit accessToken per XOAUTH2 (oder OAUTHBEARER) an; kein pass
    expect(imap.auth).toEqual({ user: USER, accessToken: token });
    expect(imap).toMatchObject({ secure: true, logger: false, emitLogs: false });
    const smtp = smtpTransportOptions({
      host: "smtp-mail.outlook.com",
      port: 587,
      user: USER,
      password: "",
      accessToken: token,
    });
    expect(smtp.auth).toEqual({ type: "OAuth2", user: USER, accessToken: token });
    // Die Regeln aus #108 bleiben: STARTTLS Pflicht, eigener Gruß, kein Datei- oder URL-Zugriff
    expect(smtp).toMatchObject({
      requireTLS: true,
      name: "[127.0.0.1]",
      disableFileAccess: true,
      disableUrlAccess: true,
    });
    // Ohne Token wie bisher mit Passwort
    const withPassword = { host: "imap.example.org", port: 993, user: USER, folder: "INBOX" };
    expect(imapClientOptions({ ...withPassword, password: "pw" }).auth).toEqual({
      user: USER,
      pass: "pw",
    });
  });

  it("Server zum Senden: Outlook.com für private Adressen, sonst Microsoft 365", () => {
    for (const address of [
      "a@outlook.com",
      "a@outlook.de",
      "a@hotmail.com",
      "a@live.de",
      "a@msn.com",
    ]) {
      expect(microsoftSmtpServer(address)).toEqual({ host: "smtp-mail.outlook.com", port: 587 });
    }
    expect(microsoftSmtpServer("a@firma.example")).toEqual({
      host: "smtp.office365.com",
      port: 587,
    });
    // Die Oberfläche zeigt denselben Server wie der Server
    const presets: Record<string, MailPreset> = {
      microsoft: {
        host: "outlook.office365.com",
        port: 993,
        smtp: { host: "smtp-mail.outlook.com", port: 587 },
      },
    };
    expect(presetOf(presets, "outlook.office365.com", "a@firma.example")).toEqual({
      key: "microsoft",
      host: "smtp.office365.com",
      port: 587,
    });
    expect(presetOf(presets, "outlook.office365.com", "a@hotmail.de")).toEqual({
      key: "microsoft",
      host: "smtp-mail.outlook.com",
      port: 587,
    });
  });
});

describe("nie über MCP, API oder Protokoll", () => {
  it("nach dem Verbinden steht kein Token in Antworten der API und des MCP-Servers", async () => {
    const t = await testDir("microsoft-mcp");
    const ms = fakeMicrosoft();
    ms.tokenReplies.push(granted("at-1-Geheim", "rt-1-Geheim"));
    const app = await createApp({
      dataDir: t.dir,
      recipesDir: "recipes",
      deliveryIntervalMs: 0,
      fetch: ms.fetch,
    });
    const texts: string[] = [];
    const request = async (path: string, init: RequestInit = {}) => {
      const response = await app.app.request(`http://localhost${path}`, {
        ...init,
        headers: { host: "localhost", "content-type": "application/json", ...init.headers },
      });
      const text = await response.text();
      texts.push(text);
      return text;
    };
    try {
      await request("/api/v1/settings/mail/microsoft", {
        method: "POST",
        body: JSON.stringify({ user: USER, clientId: CLIENT_ID }),
      });
      await until(
        async () => JSON.parse(await request("/api/v1/settings/mail/microsoft")).status,
        (v) => v === "connected",
      );
      await request("/api/v1/settings/mail");
      await request("/api/v1/settings/smtp");
      await request("/api/v1/openapi.json");
      await request("/api/v1/settings/access", {
        method: "PUT",
        body: JSON.stringify({ enabled: true }),
      });
      const { token } = JSON.parse(
        await request("/api/v1/settings/access/tokens", {
          method: "POST",
          body: JSON.stringify({ name: "Test", scopes: ["read", "fetch", "develop"] }),
        }),
      );
      const mcp = (method: string, params: unknown = {}) =>
        request("/api/mcp", {
          method: "POST",
          headers: {
            authorization: `Bearer ${token}`,
            accept: "application/json, text/event-stream",
          },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        });
      const tools = JSON.parse(await mcp("tools/list")).result.tools as { name: string }[];
      expect(tools.length).toBeGreaterThan(0);
      // Kein Werkzeug gibt die Einstellungen des Postfachs heraus
      expect(tools.map((tool) => tool.name).filter((n) => /mail|setting|token/i.test(n))).toEqual(
        [],
      );
      for (const name of ["overview", "accounts", "invoices", "deliveries"]) {
        await mcp("tools/call", { name, arguments: {} });
      }
      for (const text of texts) expectNoSecret(text);
    } finally {
      await app.close();
      await t.cleanup();
    }
  });

  afterAll(() => {
    for (const line of consoleOutput) expectNoSecret(line);
  });
});
