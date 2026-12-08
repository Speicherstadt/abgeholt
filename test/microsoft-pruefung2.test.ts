/**
 * Prüfung #85, zweite Prüfung (Stand 5ff5f23): Randfälle von „Mit Microsoft verbinden“, wenn die Person währenddessen
 * etwas anderes einrichtet. Nachgebauter Endpunkt von Microsoft, erfundene Werte.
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
  const t = await testDir("microsoft-pruefung2");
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
describe("Mit Microsoft verbinden: anderes Postfach eingerichtet, während Microsoft wartet", () => {
  let s: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    s = await setup();
  });
  afterEach(() => s.close());

  it("Gmail gespeichert, während Microsoft noch wartet: eine späte Bestätigung ersetzt das Gmail-Postfach nicht", async () => {
    // Verbinden läuft, Microsoft wartet noch auf die Bestätigung
    await s.call("POST", "/settings/mail/microsoft", { user: USER, clientId: CLIENT_ID });
    expect((await s.status()).status).toBe("pending");
    // Die Person wählt doch Gmail und speichert mit App-Passwort
    const saved = await s.call("PUT", "/settings/mail", {
      host: "imap.gmail.com",
      port: 993,
      user: "ich@gmail.example",
      password: "App-Passwort",
      folder: "INBOX",
    });
    expect(saved.status).toBe(200);
    // Später bestätigt jemand den alten Code bei Microsoft
    s.ms.tokenReplies.push(granted("at-1", "rt-1"));
    await new Promise((r) => setTimeout(r, 200));
    // Ohne Abbruch beim Speichern stünde jetzt still das Microsoft-Konto statt Gmail da
    expect((await s.call("GET", "/settings/mail")).json.data).toMatchObject({
      host: "imap.gmail.com",
      user: "ich@gmail.example",
      hasPassword: true,
    });
  });
});
