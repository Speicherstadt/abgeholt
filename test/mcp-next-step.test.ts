/**
 * Nächster Schritt im MCP-Werkzeug `overview`, wenn es um die Anmeldung geht: derselbe Rat wie in der Kontenliste
 * (src/ui/pages/next-step.ts). Reicht ein Abruf, soll der Assistent niemanden ins Login-Fenster schicken.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defineBrowserRecipe } from "../src/recipe/contract.ts";
import { type Db, openDb } from "../src/server/db/index.ts";
import { accounts, runs } from "../src/server/db/schema.ts";
import { MCP_TOOLS } from "../src/server/mcp/tools.ts";
import { loadCipher } from "../src/server/secrets.ts";
import { createService, type Service } from "../src/server/service.ts";
import { testDir } from "./helpers.ts";

const unused = async () => {
  throw new Error("nicht gebraucht");
};

const portal = defineBrowserRecipe({
  id: "portal",
  name: "Portal",
  version: "1.0.0",
  loginUrl: "https://portal.example/login",
  isLoggedIn: unused,
  login: unused,
  loginMethods: { password: "auto", "email-code": "auto", google: "window" },
  listInvoices: unused,
  download: unused,
});

const secrets = { "login.username": "ich@example.com", "login.password": "geheim" };

/** Dasselbe Rezept nach einem Update ohne automatischen Login */
const withoutLogin = defineBrowserRecipe({
  ...portal,
  login: undefined,
  loginMethods: undefined,
});

let recipes: Map<string, { recipe: typeof portal; readme: null }>;
let service: Service;
let db: Db;
let cleanup: () => Promise<void>;

beforeEach(async () => {
  const t = await testDir("mcp-next-step");
  cleanup = t.cleanup;
  db = openDb(`${t.dir}/abgeholt.db`);
  recipes = new Map([["portal", { recipe: portal, readme: null }]]);
  service = createService({
    db,
    dataDir: t.dir,
    recipes,
    cipher: await loadCipher(t.dir),
  });
});

afterEach(async () => {
  await service.idle();
  db.$client.close();
  await cleanup();
});

async function afterRun(input: {
  status?: "ok" | "failed" | "running" | "login_required";
  secrets?: Record<string, string>;
  errors?: { step: string; message: string }[];
  session?: boolean;
  loginMethod?: "email-code" | "google";
  updatedRecipe?: boolean;
}) {
  const a = await service.createAccount({
    recipeId: "portal",
    name: "Portal",
    secrets: input.secrets,
    loginMethod: input.loginMethod,
  });
  db.insert(runs)
    .values({
      id: "run-1",
      accountId: a.id,
      recipeId: "portal",
      recipeVersion: "1.0.0",
      status: input.status ?? "login_required",
      since: "2026-01-01",
      startedAt: "2026-12-02T10:00:00.000Z",
      errors: JSON.stringify(input.errors ?? []),
    })
    .run();
  if (input.session) await service.importSession(a.id, { cookies: [], origins: [] });
  if (input.updatedRecipe) recipes.set("portal", { recipe: withoutLogin, readme: null });
  return advice();
}

async function advice() {
  const tool = MCP_TOOLS.find((t) => t.name === "overview")!;
  const result = (await tool.run({}, { service, base: "http://localhost" })) as {
    accounts: { nextStep: string | null }[];
  };
  return result.accounts[0]?.nextStep;
}

describe("overview: nächster Schritt nach „Anmeldung nötig“", () => {
  it("rät zum Abruf, wenn er sich mit Zugangsdaten selbst anmeldet", async () => {
    expect(await afterRun({ secrets })).toMatch(/^Fetch again/);
  });

  it("rät zum Abruf, wenn inzwischen eine Sitzung gespeichert ist", async () => {
    expect(await afterRun({ session: true })).toMatch(/^Fetch again/);
  });

  it("rät zu „Sign in“, wenn das Rezept sich nach einem Update nicht mehr selbst anmeldet", async () => {
    expect(await afterRun({ secrets, updatedRecipe: true })).toContain("“Sign in”");
  });

  it("rät beim Code per E-Mail auch ohne Passwort zum Abruf (#144)", async () => {
    const user = { "login.username": "ich@example.com" };
    expect(await afterRun({ secrets: user, loginMethod: "email-code" })).toMatch(/^Fetch again/);
  });

  it("rät bei Google zu „Sign in“, auch mit gespeichertem Passwort (#144)", async () => {
    expect(await afterRun({ secrets, loginMethod: "google" })).toContain("“Sign in”");
  });

  it("rät zum Abruf, wenn die Zugangsdaten aus einer Quelle kommen (#65)", async () => {
    await afterRun({});
    db.update(accounts).set({ credentialMode: "source" }).run();
    expect(await advice()).toMatch(/^Fetch again/);
  });

  it("rät zu „Sign in“, wenn die Sitzung älter ist als der Abruf", async () => {
    await afterRun({ session: true });
    db.update(accounts).set({ sessionSavedAt: "2026-12-01T10:00:00.000Z" }).run();
    expect(await advice()).toContain("“Sign in”");
  });

  it("rät zu „Sign in“ ohne Zugangsdaten", async () => {
    expect(await afterRun({})).toContain("“Sign in”");
  });

  it("rät nach gescheitertem Login nicht zum nächsten Versuch mit denselben Zugangsdaten", async () => {
    const errors = [{ step: "Anmelden", message: "Nach dem Login nicht angemeldet" }];
    expect(await afterRun({ secrets, errors })).toContain("“Sign in”");
  });
});

describe("overview: nächster Schritt ohne Sitzung (etwa nach „Sitzung vergessen“, #246)", () => {
  it("rät zu „Sign in“, sonst hält der Assistent ein Konto für bereit, dessen Abruf nur scheitern kann", async () => {
    expect(await afterRun({ status: "ok" })).toContain("“Sign in”");
  });

  it("rät auch nach einem gescheiterten Abruf zu „Sign in“ statt zum nächsten Versuch", async () => {
    expect(await afterRun({ status: "failed" })).toContain("“Sign in”");
  });

  it("rät vor dem ersten Abruf zu „Sign in“", async () => {
    await service.createAccount({ recipeId: "portal", name: "Portal" });
    expect(await advice()).toContain("“Sign in”");
  });

  it("rät zu nichts, wenn der Abruf sich selbst anmeldet, eine Sitzung da ist oder er schon läuft", async () => {
    expect(await afterRun({ status: "ok", secrets })).toBeNull();
    db.update(accounts).set({ loginMethod: "google" }).run();
    expect(await advice()).toContain("“Sign in”");
    db.update(runs).set({ status: "running" }).run();
    expect(await advice()).toBeNull();
    db.update(runs).set({ status: "ok" }).run();
    const [a] = await service.listAccounts();
    await service.importSession(a!.id, { cookies: [], origins: [] });
    expect(await advice()).toBeNull();
  });
});
