/**
 * Prüfung #85 (Prüfstufe 3): Randfälle von „Mit Microsoft verbinden“, wenn sich während eines laufenden Vorgangs
 * das Postfach ändert. Nachgebauter Endpunkt von Microsoft, erfundene Werte.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApi } from "../src/server/api.ts";
import { openDb } from "../src/server/db/index.ts";
import { loadCipher } from "../src/server/secrets.ts";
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

/** Endpunkt von Microsoft; eine Antwort auf token darf auch ein Promise sein, das der Test später erfüllt */
function fakeMicrosoft() {
  const calls: { url: string; body: URLSearchParams }[] = [];
  const tokenReplies: (Reply | Promise<Reply>)[] = [];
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
      return reply({
        device_code: "dc-1",
        user_code: "ABCD-1234",
        verification_uri: "https://microsoft.com/devicelogin",
        expires_in: 900,
        interval: 0,
      });
    }
    return reply(await (tokenReplies.shift() ?? { error: "authorization_pending" }));
  }) as typeof globalThis.fetch;
  return { fetch, calls, tokenReplies };
}

async function setup() {
  const t = await testDir("microsoft-race");
  const db = openDb(`${t.dir}/abgeholt.db`);
  const ms = fakeMicrosoft();
  const logins: string[] = [];
  const service = createService({
    db,
    dataDir: t.dir,
    recipes: new Map(),
    cipher: await loadCipher(t.dir),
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
  const connect = async () => {
    expect(
      (await call("POST", "/settings/mail/microsoft", { user: USER, clientId: CLIENT_ID })).status,
    ).toBe(200);
    return until(status, (s) => s.status !== "pending");
  };
  return {
    ms,
    call,
    status,
    connect,
    logins,
    async close() {
      await service.idle();
      db.$client.close();
      await t.cleanup();
    },
  };
}

describe("Mit Microsoft verbinden: Postfach ändert sich währenddessen", () => {
  let s: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    s = await setup();
  });
  afterEach(() => s.close());

  it("Postfach entfernt, während Microsoft noch auf die Bestätigung wartet: es kommt nicht wieder", async () => {
    // Verbinden läuft, Microsoft wartet noch („authorization_pending“)
    await s.call("POST", "/settings/mail/microsoft", { user: USER, clientId: CLIENT_ID });
    expect((await s.status()).status).toBe("pending");
    // Die Person entfernt das Postfach (Knopf „Postfach entfernen“ ist auch beim erneuten Verbinden sichtbar)
    expect((await s.call("DELETE", "/settings/mail")).status).toBe(204);
    // Danach bestätigt jemand den Code bei Microsoft
    s.ms.tokenReplies.push(granted("at-1", "rt-1"));
    await new Promise((r) => setTimeout(r, 200));
    // Entfernt heißt entfernt: kein Postfach und keine Tokens in der Datenbank
    expect((await s.call("GET", "/settings/mail")).json.data).toBeNull();
  });

  it("neu verbunden, während eine alte Erneuerung noch läuft: die neue Verbindung bleibt", async () => {
    // Verbunden, das Access-Token läuft gleich ab
    s.ms.tokenReplies.push(granted("at-alt", "rt-alt", 0));
    expect((await s.connect()).status).toBe("connected");
    // „Postfach testen“ erneuert das Token; Microsoft antwortet langsam
    let answer: (reply: Reply) => void = () => {};
    s.ms.tokenReplies.push(new Promise<Reply>((r) => (answer = r)));
    const test = s.call("POST", "/settings/mail/test");
    await until(
      () => s.ms.calls.filter((c) => c.body.get("grant_type") === "refresh_token").length,
      (n) => n === 1,
    );
    // Inzwischen verbindet die Person das Konto neu (etwa ein anderes Microsoft-Konto)
    s.ms.tokenReplies.push(granted("at-neu", "rt-neu"));
    expect((await s.connect()).status).toBe("connected");
    // Jetzt kommt die Antwort auf die alte Erneuerung: Microsoft lehnt den alten Refresh-Token ab
    answer({ error: "invalid_grant", error_codes: [70000] });
    await test;
    // Die frische Verbindung gilt; „erneut verbinden“ wäre falsch
    expect((await s.call("GET", "/settings/mail")).json.data.microsoft.needsReconnect).toBe(false);
    expect((await s.call("POST", "/settings/mail/test")).status).toBe(200);
    expect(s.logins.at(-1)).toBe("at-neu");
  });

  it("neu verbunden, während eine alte Erneuerung noch läuft: deren Tokens ersetzen die neuen nicht", async () => {
    s.ms.tokenReplies.push(granted("at-alt", "rt-alt", 0));
    expect((await s.connect()).status).toBe("connected");
    let answer: (reply: Reply) => void = () => {};
    s.ms.tokenReplies.push(new Promise<Reply>((r) => (answer = r)));
    const test = s.call("POST", "/settings/mail/test");
    await until(
      () => s.ms.calls.filter((c) => c.body.get("grant_type") === "refresh_token").length,
      (n) => n === 1,
    );
    s.ms.tokenReplies.push(granted("at-neu", "rt-neu", 0));
    expect((await s.connect()).status).toBe("connected");
    // Die alte Erneuerung gelingt doch noch, mit Tokens des alten Kontos
    answer(granted("at-alt-2", "rt-alt-2"));
    await test;
    // Der nächste Test meldet sich mit der neuen Verbindung an (Access-Token über deren Refresh-Token erneuert),
    // nicht mit dem Token des alten Kontos
    s.ms.tokenReplies.push(granted("at-neu-2", "rt-neu-2"));
    await s.call("POST", "/settings/mail/test");
    expect(s.logins.at(-1)).toBe("at-neu-2");
  });
});
