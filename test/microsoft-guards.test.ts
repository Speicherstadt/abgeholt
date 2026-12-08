/**
 * Review #85, Runde 2: Prüfregeln von „Mit Microsoft verbinden“, die bisher kein Test festhielt (Gegenprobe: Regel
 * ausgeschaltet, alle Tests grün). Jeder Test hier ist auf 5d23ab1 grün und wird rot, wenn seine Regel fehlt.
 * Nachgebauter Endpunkt von Microsoft, erfundene Werte, kein Netz.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApi } from "../src/server/api.ts";
import { openDb } from "../src/server/db/index.ts";
import { type Cipher, loadCipher } from "../src/server/secrets.ts";
import { createService } from "../src/server/service.ts";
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

/** Cipher, dessen nächste Verschlüsselung auf Wunsch anhält oder einmal scheitert */
function controlledCipher(inner: Cipher) {
  let held: { reached: () => void; release: Promise<void> } | null = null;
  let failNext = false;
  const cipher: Cipher = {
    async encrypt(value) {
      if (failNext) {
        failNext = false;
        throw new Error("Verschlüsseln gescheitert");
      }
      if (held) {
        const current = held;
        held = null;
        current.reached();
        await current.release;
      }
      return inner.encrypt(value);
    },
    decrypt: (ciphertext) => inner.decrypt(ciphertext),
  };
  const holdEncrypt = () => {
    let reached = () => {};
    let release = () => {};
    const reachedPromise = new Promise<void>((r) => (reached = r));
    held = { reached, release: new Promise<void>((r) => (release = r)) };
    return { reached: reachedPromise, release };
  };
  return { cipher, holdEncrypt, failEncrypt: () => (failNext = true) };
}

/**
 * Endpunkt von Microsoft: jeder Gerätecode ist neu (dc-1, dc-2, …). Antworten auf den Gerätecode je Code
 * (`confirm`), auf den Refresh der Reihe nach (`refreshReplies`, auch als Promise).
 */
function fakeMicrosoft() {
  const calls: { url: string; body: URLSearchParams }[] = [];
  const confirmed = new Map<string, Reply>();
  const refreshReplies: (Reply | Promise<Reply>)[] = [];
  let codes = 0;
  const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = new URLSearchParams(String(init?.body ?? ""));
    calls.push({ url, body });
    const reply = (value: Reply) =>
      new Response(JSON.stringify(value), {
        status: value.error ? 400 : 200,
        headers: { "content-type": "application/json" },
      });
    if (url.endsWith("/devicecode")) {
      codes += 1;
      return reply({
        device_code: `dc-${codes}`,
        user_code: `CODE-${codes}`,
        verification_uri: "https://microsoft.com/devicelogin",
        expires_in: 900,
        interval: 0,
      });
    }
    if (body.get("grant_type") === "refresh_token") {
      return reply(await (refreshReplies.shift() ?? { error: "temporarily_unavailable" }));
    }
    const code = body.get("device_code") ?? "";
    const answer = confirmed.get(code);
    if (answer) confirmed.delete(code);
    return reply(answer ?? { error: "authorization_pending" });
  }) as typeof globalThis.fetch;
  return {
    fetch,
    calls,
    refreshReplies,
    /** Bestätigt den Gerätecode `code` bei Microsoft; die nächste Abfrage dazu bekommt die Tokens */
    confirm: (code: string, tokens: Reply) => confirmed.set(code, tokens),
    pollsFor: (code: string) => calls.filter((c) => c.body.get("device_code") === code).length,
    refreshTokensSent: () =>
      calls
        .filter((c) => c.body.get("grant_type") === "refresh_token")
        .map((c) => c.body.get("refresh_token")),
  };
}

async function setup() {
  const t = await testDir("microsoft-guards");
  const db = openDb(`${t.dir}/abgeholt.db`);
  const ms = fakeMicrosoft();
  const control = controlledCipher(await loadCipher(t.dir));
  const logins: string[] = [];
  const service = createService({
    db,
    dataDir: t.dir,
    recipes: new Map(),
    cipher: control.cipher,
    now: () => new Date("2026-12-05T10:00:00Z"),
    fetch: ms.fetch,
    testMailbox: async (s) => {
      logins.push(s.accessToken ?? "");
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
  const status = async () => (await call("GET", "/settings/mail/microsoft")).json;
  /** Verbinden starten; liefert den Gerätecode, den der Server bei Microsoft geholt hat */
  const start = async (user = USER) => {
    expect(
      (await call("POST", "/settings/mail/microsoft", { user, clientId: CLIENT_ID })).status,
    ).toBe(200);
    return `dc-${ms.calls.filter((c) => c.url.endsWith("/devicecode")).length}`;
  };
  /** Verbinden und bestätigen, bis „connected“ */
  const connect = async (tokens: Reply, user = USER) => {
    const code = await start(user);
    ms.confirm(code, tokens);
    expect((await until(status, (s) => s.status !== "pending")).status).toBe("connected");
  };
  return {
    ms,
    call,
    status,
    start,
    connect,
    logins,
    service,
    ...control,
    async close() {
      service.cancelMicrosoft();
      await service.idle();
      db.$client.close();
      await t.cleanup();
    },
  };
}

describe("Mit Microsoft verbinden: Prüfregeln mit Test (Review #85, Runde 2)", () => {
  let s: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    s = await setup();
  });
  afterEach(() => s.close());

  it("Warteschlange: ohne Verkettung schreibt eine Erneuerung den alten Ordner über das gerade gespeicherte „Codes“", async () => {
    await s.connect(granted("at-1", "rt-1", 0));
    // „Postfach testen“ erneuert das Token; dessen Speichern hält beim Verschlüsseln an (Warteschlange belegt)
    const renewing = s.holdEncrypt();
    s.ms.refreshReplies.push(granted("at-2", "rt-2", 0));
    const test = s.call("POST", "/settings/mail/test");
    await renewing.reached;
    // Währenddessen speichert die Person einen anderen Ordner
    const save = s.call("PUT", "/settings/mail", {
      host: "outlook.office365.com",
      port: 993,
      user: USER,
      folder: "Codes",
    });
    await new Promise((r) => setTimeout(r, 30));
    renewing.release();
    expect((await test).status).toBe(200);
    expect((await save).status).toBe(200);
    // Beides bleibt: der Ordner der Person und der neue Refresh-Token der Erneuerung
    expect((await s.call("GET", "/settings/mail")).json.data.folder).toBe("Codes");
    s.ms.refreshReplies.push(granted("at-3", "rt-3"));
    await s.call("POST", "/settings/mail/test");
    expect(s.ms.refreshTokensSent()).toEqual(["rt-1", "rt-2"]);
  });

  it("Warteschlange: ohne Auffangen blockiert ein gescheiterter Schreibvorgang jedes spätere Speichern", async () => {
    const gmail = {
      host: "imap.gmail.com",
      port: 993,
      user: "ich@gmail.example",
      password: "App-Passwort-1",
      folder: "INBOX",
    };
    s.failEncrypt();
    expect((await s.call("PUT", "/settings/mail", gmail)).status).toBeGreaterThanOrEqual(400);
    // Der nächste Versuch klappt
    const second = await s.call("PUT", "/settings/mail", { ...gmail, folder: "Codes" });
    expect(second.status).toBe(200);
    expect((await s.call("GET", "/settings/mail")).json.data.folder).toBe("Codes");
  });

  it("geteilte Erneuerung: ohne Vergleich des Refresh-Tokens bekommt die neue Verbindung das Token der alten", async () => {
    await s.connect(granted("at-alt", "rt-alt", 0));
    // Eine Erneuerung der alten Verbindung läuft; Microsoft antwortet langsam
    let answer: (reply: Reply) => void = () => {};
    s.ms.refreshReplies.push(new Promise<Reply>((r) => (answer = r)));
    const oldTest = s.call("POST", "/settings/mail/test");
    await until(
      () => s.ms.refreshTokensSent().length,
      (n) => n === 1,
    );
    // Die Person verbindet ein anderes Konto; dessen Access-Token läuft auch gleich ab
    await s.connect(granted("at-neu", "rt-neu", 0), "anders@outlook.com");
    // Ein Test mit der neuen Verbindung, während die alte Erneuerung noch läuft
    s.ms.refreshReplies.push(granted("at-neu-2", "rt-neu-2"));
    const newTest = s.call("POST", "/settings/mail/test");
    await new Promise((r) => setTimeout(r, 30));
    answer(granted("at-alt-2", "rt-alt-2"));
    await oldTest;
    await newTest;
    // Der neue Test hat sich mit einem Token der neuen Verbindung angemeldet
    expect(s.ms.refreshTokensSent()).toEqual(["rt-alt", "rt-neu"]);
    expect(s.logins).toContain("at-neu-2");
  });

  it("Abbrechen, während das Speichern der Verbindung noch in der Warteschlange wartet: sonst ist das Konto trotzdem verbunden", async () => {
    await s.connect(granted("at-1", "rt-1", 0));
    // Warteschlange belegt: eine Erneuerung hält beim Verschlüsseln an
    const renewing = s.holdEncrypt();
    s.ms.refreshReplies.push(granted("at-2", "rt-2", 0));
    const test = s.call("POST", "/settings/mail/test");
    await renewing.reached;
    // Erneut verbinden; Microsoft bestätigt, das Speichern reiht sich hinter der Erneuerung ein
    const code = await s.start("anders@outlook.com");
    s.ms.confirm(code, granted("at-neu", "rt-neu"));
    await until(
      () => s.ms.pollsFor(code),
      (n) => n >= 1,
    );
    await new Promise((r) => setTimeout(r, 30));
    // Die Person bricht ab
    expect((await s.call("DELETE", "/settings/mail/microsoft")).status).toBe(204);
    renewing.release();
    await test;
    await s.service.idle();
    await new Promise((r) => setTimeout(r, 30));
    // Abgebrochen heißt: die bisherige Verbindung bleibt
    expect((await s.call("GET", "/settings/mail")).json.data.user).toBe(USER);
  });

  it("erneut verbinden: ohne Abbruch des alten Verbindens speichert dessen Bestätigung später das falsche Konto", async () => {
    const first = await s.start("erstes@outlook.com");
    // Die Person startet neu, etwa mit korrigierter Adresse
    const second = await s.start(USER);
    expect(second).not.toBe(first);
    // Danach bestätigt jemand den alten Code bei Microsoft
    s.ms.confirm(first, granted("at-alt", "rt-alt"));
    await new Promise((r) => setTimeout(r, 200));
    expect((await s.call("GET", "/settings/mail")).json.data).toBeNull();
    expect(s.ms.pollsFor(first)).toBeLessThanOrEqual(1);
  });

  it("slow_down (RFC 8628, 3.5): ohne längeres Intervall fragt Abgeholt Microsoft sofort wieder", async () => {
    const code = await s.start();
    s.ms.confirm(code, { error: "slow_down" });
    await until(
      () => s.ms.pollsFor(code),
      (n) => n >= 1,
    );
    // Nach slow_down mindestens 5 Sekunden Pause; in einer halben Sekunde also keine weitere Abfrage
    await new Promise((r) => setTimeout(r, 500));
    expect(s.ms.pollsFor(code)).toBe(1);
  });
});
