/**
 * Sitzung vergessen (#246) über den Dienst: Ein laufender Abruf und ein offenes Login-Fenster speichern am Ende ihre
 * Sitzung. Solange einer davon läuft, lehnt der Server darum ab, sonst wäre die vergessene Sitzung gleich wieder da.
 * Mit echtem Chromium, ohne Portal.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defineBrowserRecipe } from "../src/recipe/contract.ts";
import type { LoginResult } from "../src/recipe/login-window.ts";
import { type Db, openDb } from "../src/server/db/index.ts";
import { accounts } from "../src/server/db/schema.ts";
import { loadCipher } from "../src/server/secrets.ts";
import { createService, type Service } from "../src/server/service.ts";
import { testDir } from "./helpers.ts";

const session = { cookies: [], origins: [] };

/** Abruf und Login-Fenster warten, bis der Test sie freigibt */
let gate = Promise.withResolvers<void>();
/** Läuft vor jedem Verschlüsseln */
let beforeEncrypt = async () => {};

const recipe = defineBrowserRecipe({
  id: "sitzung-de",
  name: "Sitzung",
  version: "1.0.0",
  loginUrl: "https://abgeholt.invalid/login",
  async isLoggedIn() {
    await gate.promise;
    return true;
  },
  // Nur damit das Konto Zugangsdaten annimmt
  async login() {},
  async listInvoices() {
    return [];
  },
  async download() {
    throw new Error("nicht gebraucht");
  },
});

describe("Sitzung vergessen", () => {
  let service: Service;
  let accountId: string;
  let close: () => void;
  let db: Db;
  let cleanup: () => Promise<void>;
  /** Mit welcher Sitzung das Login-Fenster startete */
  let windowSession: unknown;
  /** Wie das Login-Fenster endet */
  let loginResult: LoginResult;

  beforeEach(async () => {
    gate = Promise.withResolvers<void>();
    beforeEncrypt = async () => {};
    windowSession = undefined;
    loginResult = { status: "ok", session };
    const t = await testDir("forget-session");
    cleanup = t.cleanup;
    db = openDb(`${t.dir}/abgeholt.db`);
    close = () => db.$client.close();
    const cipher = await loadCipher(t.dir);
    service = createService({
      db,
      dataDir: t.dir,
      recipes: new Map([["sitzung-de", { recipe, readme: null }]]),
      cipher: {
        ...cipher,
        async encrypt(value) {
          await beforeEncrypt();
          return cipher.encrypt(value);
        },
      },
      interactiveLogin: async (input): Promise<LoginResult> => {
        windowSession = input.session;
        await gate.promise;
        return loginResult;
      },
    });
    const account = await service.createAccount({
      recipeId: "sitzung-de",
      name: "Privat",
      secrets: { "login.username": "beispiel", "login.password": "beispiel" },
    });
    accountId = account.id;
    await service.importSession(accountId, session);
  });

  afterEach(async () => {
    gate.resolve();
    await service.idle();
    close();
    await cleanup();
  });

  it("lehnt während eines Abrufs mit 409 ab und behält die Sitzung, sonst speichert der Abruf sie danach wieder", async () => {
    await service.startRun(accountId);
    await expect(service.forgetSession(accountId)).rejects.toMatchObject({
      status: 409,
      messageCode: "run_in_progress",
    });
    expect((await service.getAccount(accountId)).sessionSavedAt).not.toBeNull();

    gate.resolve();
    await service.idle();
    expect((await service.forgetSession(accountId)).sessionSavedAt).toBeNull();
  });

  it("lehnt bei offenem Login-Fenster mit 409 ab und behält die Sitzung, sonst speichert das Fenster sie danach wieder", async () => {
    await service.startLogin(accountId);
    await expect(service.forgetSession(accountId)).rejects.toMatchObject({
      status: 409,
      messageCode: "login_window_open",
    });
    expect((await service.getAccount(accountId)).sessionSavedAt).not.toBeNull();
  });

  it("auch das Löschen des Kontos lehnt während eines Abrufs und bei offenem Login-Fenster mit 409 ab, sonst verschwindet das Konto mitten im Abruf", async () => {
    await service.startRun(accountId);
    expect(() => service.deleteAccount(accountId)).toThrowError(
      expect.objectContaining({ status: 409, messageCode: "run_in_progress" }),
    );
    gate.resolve();
    await service.idle();
    gate = Promise.withResolvers<void>();
    await service.startLogin(accountId);
    expect(() => service.deleteAccount(accountId)).toThrowError(
      expect.objectContaining({ status: 409, messageCode: "login_window_open" }),
    );
    expect((await service.getAccount(accountId)).name).toBe("Privat");
  });

  it("speichert ein Testlauf nichts, bleibt die Meldung des Login-Fensters, sonst fehlt der Grund, obwohl niemand angemeldet ist", async () => {
    const encrypting = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    gate.resolve();
    beforeEncrypt = async () => {
      encrypting.resolve();
      await release.promise;
    };
    const trial = service.testRecipe("sitzung-de", { accountId });
    await encrypting.promise;
    await service.forgetSession(accountId);
    loginResult = {
      status: "cancelled",
      messageCode: "login_window_closed",
      message: "Fenster geschlossen",
    };
    await service.startLogin(accountId);
    await expect
      .poll(async () => (await service.getAccount(accountId)).login?.messageCode)
      .toBe("login_window_closed");
    release.resolve();
    expect((await trial).status).toBe("ok");
    expect(await service.getAccount(accountId)).toMatchObject({
      sessionSavedAt: null,
      login: { status: "cancelled", messageCode: "login_window_closed" },
    });
  });

  it("danach zählt das Konto für den Punkt in der Navigation, außer es meldet sich selbst an oder wird gerade abgerufen", async () => {
    const waiting = async () => (await service.overview()).accountsNeedingAttention;
    const manual = await service.createAccount({ recipeId: "sitzung-de", name: "Handy" });
    expect(await waiting()).toBe(1);
    await service.importSession(manual.id, session);
    expect(await waiting()).toBe(0);
    await service.forgetSession(accountId);
    expect(await waiting()).toBe(0);
    await service.forgetSession(manual.id);
    expect(await waiting()).toBe(1);
    await service.startRun(manual.id);
    expect(await waiting()).toBe(0);
  });

  it.each(["sessionCiphertext", "secretsCiphertext"] as const)(
    "ein Konto mit nicht lesbarem %s zählt für den Punkt in der Navigation, auch mit automatischem Login",
    async (column) => {
      db.update(accounts)
        .set({ [column]: "kaputt" })
        .run();
      expect((await service.overview()).accountsNeedingAttention).toBe(1);
    },
  );

  it("bleibt vergessen, wenn gerade ein Testlauf des Rezepts mit diesem Konto läuft, sonst bringt dessen Ende die Sitzung zurück", async () => {
    const trial = service.testRecipe("sitzung-de", { accountId });
    await service.forgetSession(accountId);
    gate.resolve();
    expect((await trial).status).toBe("ok");
    expect((await service.getAccount(accountId)).sessionSavedAt).toBeNull();
  });

  it("bleibt vergessen, auch wenn der Testlauf seine Sitzung gerade verschlüsselt, sonst schreibt er sie danach zurück", async () => {
    gate.resolve();
    const encrypting = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    beforeEncrypt = async () => {
      encrypting.resolve();
      await release.promise;
    };
    const trial = service.testRecipe("sitzung-de", { accountId });
    await encrypting.promise;
    await service.forgetSession(accountId);
    release.resolve();
    expect((await trial).status).toBe("ok");
    expect((await service.getAccount(accountId)).sessionSavedAt).toBeNull();
  });

  it("nach neuer Anmeldung während eines Testlaufs bleibt die neue Sitzung, sonst ist das Konto wieder mit dem alten Portal-Konto angemeldet", async () => {
    const other = { cookies: [], origins: [{ origin: "https://neu.example", localStorage: [] }] };
    const trial = service.testRecipe("sitzung-de", { accountId });
    await service.forgetSession(accountId);
    await service.importSession(accountId, other);
    gate.resolve();
    expect((await trial).status).toBe("ok");
    await service.startLogin(accountId);
    await expect.poll(() => windowSession).toEqual(other);
  });

  it("ein Testlauf ohne gespeicherte Sitzung speichert seine am Konto, sonst ginge die automatische Anmeldung verloren", async () => {
    await service.forgetSession(accountId);
    gate.resolve();
    expect((await service.testRecipe("sitzung-de", { accountId })).status).toBe("ok");
    expect((await service.getAccount(accountId)).sessionSavedAt).not.toBeNull();
  });

  it("lässt die Zugangsdaten stehen und öffnet das Login-Fenster danach ohne Sitzung, sonst wäre man dort wieder mit demselben Portal-Konto angemeldet", async () => {
    const before = await service.getAccount(accountId);
    const after = await service.forgetSession(accountId);
    expect(after).toEqual({ ...before, sessionSavedAt: null });
    expect(after.secretNames).toEqual(["login.username", "login.password"]);

    await service.startLogin(accountId);
    await expect.poll(() => windowSession).toBeNull();
  });
});
