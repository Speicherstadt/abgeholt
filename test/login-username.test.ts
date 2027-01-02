/**
 * Benutzername des automatischen Logins: Die Oberfläche bekommt ihn zurück, damit „Konto bearbeiten“ ihn zeigt und
 * die Zugangsdaten nicht verschwunden wirken. Passwort und TOTP-Geheimnis gibt die API nie heraus, und Programme oder
 * KI-Assistenten mit API-Token sehen auch den Benutzernamen nicht. Alle Werte erfunden.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.ts";
import { patchSecrets } from "../src/ui/demo/credentials.ts";
import { testDir } from "./helpers.ts";

let app: Awaited<ReturnType<typeof createApp>>;
let cleanup: () => Promise<void>;
let accountId: string;

const USERNAME = "ich@beispiel.test";
const PASSWORD = "Pw-login-9x4k";

beforeAll(async () => {
  const t = await testDir("login-username");
  cleanup = t.cleanup;
  app = await createApp({
    dataDir: t.dir,
    recipesDir: "recipes",
    credentialSourcesDir: "credential-sources",
    deliveryIntervalMs: 0,
  });
  accountId = (
    await app.service.createAccount({
      recipeId: "github",
      name: "GitHub",
      secrets: { "login.username": USERNAME, "login.password": PASSWORD },
    })
  ).id;
});

afterAll(async () => {
  await app.close();
  await cleanup();
});

async function request(path: string, init: { method?: string; body?: unknown; token?: string }) {
  const host = init.token ? "rechner.lan" : "localhost";
  const response = await app.app.request(`http://${host}${path}`, {
    method: init.method ?? "GET",
    headers: {
      host,
      ...(init.token ? { authorization: `Bearer ${init.token}` } : {}),
      ...(init.body ? { "content-type": "application/json" } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const text = await response.text();
  return { status: response.status, text, json: text ? JSON.parse(text) : null };
}

async function readToken() {
  await request("/api/v1/settings/access", { method: "PUT", body: { enabled: true } });
  const created = await request("/api/v1/settings/access/tokens", {
    method: "POST",
    body: { name: "Lesen", scopes: ["read"] },
  });
  return created.json.token as string;
}

describe("Benutzername des automatischen Logins", () => {
  it("kommt für die Oberfläche zurück, das Passwort nicht", async () => {
    const one = await request(`/api/v1/accounts/${accountId}`, {});
    expect(one.json.loginUsername).toBe(USERNAME);
    expect(one.json.secretNames).toEqual(["login.username", "login.password"]);
    expect(one.text).not.toContain(PASSWORD);
    const list = await request("/api/v1/accounts", {});
    expect(list.json.data[0].loginUsername).toBe(USERNAME);
  });

  it("ist null bei Konten ohne Benutzernamen", async () => {
    const other = await app.service.createAccount({
      recipeId: "cloudflare",
      name: "Cloudflare",
      secrets: { token: "t" },
    });
    expect(other.loginUsername).toBeNull();
    await app.service.deleteAccount(other.id);
  });

  it("Angriff: ein Token mit Leserecht bekommt weder Benutzernamen noch Passwort", async () => {
    const token = await readToken();
    const one = await request(`/api/v1/accounts/${accountId}`, { token });
    expect(one.status).toBe(200);
    expect(one.json.loginUsername).toBeNull();
    const list = await request("/api/v1/accounts", { token });
    expect(list.status).toBe(200);
    for (const account of list.json.data) expect(account.loginUsername).toBeNull();
    for (const text of [one.text, list.text]) {
      expect(text).not.toContain(USERNAME);
      expect(text).not.toContain(PASSWORD);
    }
  });

  it("„-“ löscht ihn, wie das Formular es schickt, wenn man das Feld leert", async () => {
    const updated = await request(`/api/v1/accounts/${accountId}`, {
      method: "PATCH",
      body: { secrets: { "login.username": "-", "login.password": "" } },
    });
    expect(updated.json.loginUsername).toBeNull();
    expect(updated.json.secretNames).toEqual(["login.password"]);
  });

  it("ist null, sobald das Konto seine Zugangsdaten aus einer Vorlage holt", async () => {
    const created = await app.service.createAccount({
      recipeId: "github",
      name: "GitHub Quelle",
      secrets: { "login.username": "alt@beispiel.test", "login.password": "x" },
    });
    expect(created.loginUsername).toBe("alt@beispiel.test");
    const switched = await request(`/api/v1/accounts/${created.id}`, {
      method: "PATCH",
      body: { credentialMode: "source", credentialTemplate: "bw", credentialRef: "example.com" },
    });
    expect(switched.status).toBe(200);
    expect(switched.json.loginUsername).toBeNull();
    expect(switched.text).not.toContain("alt@beispiel.test");
    await app.service.deleteAccount(created.id);
  });

  it("Demo: Ändern übernimmt den Benutzernamen, löscht ihn mit „-“ und verwirft ihn bei einer Quelle", () => {
    const account = {
      secretNames: ["login.username", "login.password"],
      loginUsername: "a@beispiel.test",
      credentialMode: "stored" as const,
    };
    expect(patchSecrets(account, { secrets: { "login.username": "b@beispiel.test" } })).toEqual({
      secretNames: ["login.username", "login.password"],
      loginUsername: "b@beispiel.test",
    });
    expect(
      patchSecrets(account, { secrets: { "login.username": "-", "login.password": "" } }),
    ).toEqual({ secretNames: ["login.password"], loginUsername: null });
    expect(patchSecrets(account, { name: "Neu" })).toEqual({
      secretNames: ["login.username", "login.password"],
      loginUsername: "a@beispiel.test",
    });
    expect(patchSecrets(account, { credentialMode: "source" })).toEqual({
      secretNames: [],
      loginUsername: null,
    });
  });
});
