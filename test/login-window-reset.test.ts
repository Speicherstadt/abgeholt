/**
 * Die Meldung eines abgeschlossenen Login-Fensters (etwa „Fenster geschlossen, bevor die Anmeldung fertig war“)
 * verschwindet, sobald danach eine Sitzung gespeichert wird: nach einem Abruf mit automatischem Login oder einer
 * übernommenen Sitzung. Echter Chromium von Playwright, kein Portal.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defineBrowserRecipe } from "../src/recipe/contract.ts";
import { openDb } from "../src/server/db/index.ts";
import { loadCipher } from "../src/server/secrets.ts";
import { createService, type Service } from "../src/server/service.ts";
import { testDir } from "./helpers.ts";

const portal = defineBrowserRecipe({
  id: "portal",
  name: "Portal",
  version: "1.0.0",
  loginUrl: "https://portal.example/login",
  async isLoggedIn() {
    return true;
  },
  async listInvoices() {
    return [];
  },
  async download() {
    throw new Error("nicht gebraucht");
  },
});

describe("Login-Fenster: alte Meldung nach gespeicherter Sitzung", () => {
  let service: Service;
  let cleanup: () => Promise<void>;
  let close: () => void;

  beforeEach(async () => {
    const t = await testDir("login-window-reset");
    cleanup = t.cleanup;
    const db = openDb(`${t.dir}/abgeholt.db`);
    close = () => db.$client.close();
    service = createService({
      db,
      dataDir: t.dir,
      recipes: new Map([["portal", { recipe: portal, readme: null }]]),
      cipher: await loadCipher(t.dir),
      interactiveLogin: async () => ({
        status: "cancelled",
        messageCode: "login_window_closed",
        message: "Fenster geschlossen, bevor die Anmeldung fertig war",
      }),
    });
  });

  afterEach(async () => {
    await service.idle();
    close();
    await cleanup();
  });

  async function cancelledWindow() {
    const account = await service.createAccount({ recipeId: "portal", name: "Portal" });
    await service.startLogin(account.id);
    await service.idle();
    expect((await service.getAccount(account.id)).login?.status).toBe("cancelled");
    return account.id;
  }

  it("ein erfolgreicher Abruf danach löscht die Meldung des Fensters", async () => {
    const id = await cancelledWindow();
    await service.startRun(id, { since: "2026-01-01" });
    await service.idle();
    const account = await service.getAccount(id);
    expect(account.lastRun?.status).toBe("ok");
    expect(account.sessionSavedAt).not.toBeNull();
    expect(account.login).toBeNull();
  });

  it("eine übernommene Sitzung löscht die Meldung des Fensters", async () => {
    const id = await cancelledWindow();
    await service.importSession(id, { cookies: [], origins: [] });
    expect((await service.getAccount(id)).login).toBeNull();
  });
});
