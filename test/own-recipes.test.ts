/**
 * Eigene Rezepte im Datenordner: speichern und sofort laden, ein eingebautes überdecken und wiederherstellen, nur die
 * Imports eines Repo-Rezepts, Testlauf ohne Speichern; über MCP und REST nur mit dem Recht „develop“.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.ts";
import { testDir } from "./helpers.ts";

const PDF = new TextEncoder().encode("%PDF-1.4\n% Probe\n");

/** Ein API-Rezept wie im Repo, gegen einen ausgedachten Dienst */
const probeRecipe = (
  version: string,
  extra = "",
) => `${extra}import { defineApiRecipe } from "../../src/recipe/contract.ts";

export default defineApiRecipe({
  id: "probe",
  name: "Probe",
  version: "${version}",
  hosts: ["api.probe.test"],
  async listInvoices({ fetch, step }) {
    const liste = await step("Liste lesen", async () =>
      (await fetch("https://api.probe.test/rechnungen")).json(),
    );
    return liste.map((r: { nr: string; tag: string; cent: number }) => ({
      id: r.nr,
      date: r.tag,
      total: r.cent,
      title: "Probe Abo",
    }));
  },
  async download({ fetch }, invoice) {
    const r = await fetch(\`https://api.probe.test/pdf/\${invoice.id}\`);
    return { bytes: new Uint8Array(await r.arrayBuffer()) };
  },
});
`;

const fakeFetch = (async (input: RequestInfo | URL) => {
  const url = String(input);
  if (url.endsWith("/rechnungen"))
    return Response.json([
      { nr: "P-3", tag: "2026-11-01", cent: 499 },
      { nr: "P-2", tag: "2026-10-01", cent: 499 },
      { nr: "P-1", tag: "2026-09-01", cent: 499 },
    ]);
  if (url.includes("/pdf/")) return new Response(PDF);
  return new Response("nicht da", { status: 404 });
}) as typeof fetch;

let app: Awaited<ReturnType<typeof createApp>>;
let cleanup: () => Promise<void>;
let dataDir: string;

beforeAll(async () => {
  const t = await testDir("eigene");
  cleanup = t.cleanup;
  dataDir = t.dir;
  app = await createApp({
    dataDir: t.dir,
    recipesDir: "recipes",
    deliveryIntervalMs: 0,
    fetch: fakeFetch,
  });
});

afterAll(async () => {
  await app.close();
  await cleanup();
});

const recipe = (id: string) => app.service.listRecipes().find((r) => r.id === id);

describe("Eigene Rezepte", () => {
  it("speichert, lädt sofort und lädt eine neue Fassung ohne Neustart", async () => {
    expect(await app.service.saveOwnRecipe({ id: "probe", source: probeRecipe("1.0.0") })).toEqual({
      id: "probe",
      loaded: true,
      error: null,
    });
    expect(recipe("probe")).toMatchObject({
      origin: "own",
      version: "1.0.0",
      hosts: ["api.probe.test"],
    });
    await app.service.saveOwnRecipe({
      id: "probe",
      source: probeRecipe("1.0.1"),
      readme: "# Probe\n\nTest.",
    });
    expect(recipe("probe")).toMatchObject({ version: "1.0.1", readme: "# Probe\n\nTest." });
    expect((await app.service.getRecipeSource("probe")).source).toContain('version: "1.0.1"');
  });

  it("nimmt das Land eines eigenen Rezepts aus der Kennung wie bei den eingebauten", async () => {
    expect(recipe("probe")?.country).toBeNull();
    const source = probeRecipe("1.0.0").replace('id: "probe"', 'id: "probe-uk"');
    expect(await app.service.saveOwnRecipe({ id: "probe-uk", source })).toMatchObject({
      loaded: true,
    });
    expect(recipe("probe-uk")).toMatchObject({ origin: "own", country: "uk" });
    await app.service.deleteOwnRecipe("probe-uk");
    expect(recipe("probe-uk")).toBeUndefined();
  });

  it("Testlauf listet und lädt zwei zur Probe, speichert aber nichts", async () => {
    const testRun = await app.service.testRecipe("probe");
    expect(testRun.status).toBe("ok");
    // Das Ergebnis als Code: Oberfläche und MCP formulieren es je in ihrer Sprache
    expect(testRun.outcome).toBe("passed");
    expect(testRun.errors).toEqual([]);
    expect(testRun).not.toHaveProperty("hint");
    expect(testRun.found).toBe(3);
    expect(testRun.invoices[0]).toMatchObject({ id: "P-3", date: "2026-11-01", amount: 4.99 });
    expect(testRun.samples).toHaveLength(2);
    expect(testRun.samples[0]).toMatchObject({ kind: "pdf" });
    expect(app.service.listInvoices({}).total).toBe(0);
  });

  it("überdeckt ein eingebautes Rezept; gelöscht gilt wieder das eingebaute", async () => {
    const builtIn = recipe("cloudflare")!;
    const source = (await app.service.getRecipeSource("cloudflare")).source.replace(
      /version: "[^"]+"/,
      'version: "9.9.9"',
    );
    // Der Vertrag liegt im Datenordner eine Ebene höher als im Repo (recipes/global/cloudflare/)
    expect(source).toContain('from "../../src/recipe/contract.ts"');
    expect(await app.service.saveOwnRecipe({ id: "cloudflare", source })).toMatchObject({
      loaded: true,
    });
    expect(recipe("cloudflare")).toMatchObject({ origin: "own", version: "9.9.9" });
    await app.service.deleteOwnRecipe("cloudflare");
    expect(recipe("cloudflare")).toMatchObject({
      origin: "builtin",
      version: builtIn.version,
    });
  });

  it("liest den Quelltext eines eingebauten Rezepts aus seinem Länderordner", async () => {
    const source = await app.service.getRecipeSource("tesla-de");
    expect(source).toMatchObject({ origin: "builtin" });
    expect(source.source).toContain('id: "tesla-de"');
    expect(source.readme).toContain("Zuletzt geprüft");
  });

  it("lädt nur mit den Imports eines Repo-Rezepts", async () => {
    const withFs = await app.service.saveOwnRecipe({
      id: "boese",
      source: probeRecipe("1.0.0", 'import { readFileSync } from "node:fs";\n').replace(
        'id: "probe"',
        'id: "boese"',
      ),
    });
    expect(withFs.loaded).toBe(false);
    expect(withFs.error).toContain("node:fs");
    const withDynamicImport = await app.service.saveOwnRecipe({
      id: "boese",
      source: probeRecipe("1.0.0")
        .replace('id: "probe"', 'id: "boese"')
        .replace(
          "async download(",
          'async x() { await import("node:child_process"); },\n  async download(',
        ),
    });
    expect(withDynamicImport.error).toContain("node:child_process");
    expect(recipe("boese")).toBeUndefined();
  });

  it("behält ein Rezept, das nicht lädt, nicht: kein Ladefehler bleibt, die alte Fassung gilt weiter", async () => {
    const broken = await app.service.saveOwnRecipe({ id: "kaputt", source: "export default {" });
    expect(broken.loaded).toBe(false);
    expect(broken.error).toBeTruthy();
    expect(app.service.recipeErrors().map((e) => e.id)).not.toContain("kaputt");
    await expect(app.service.getRecipeSource("kaputt")).rejects.toThrow(/Kein Rezept/);

    const before = (await app.service.getRecipeSource("probe")).source;
    const wrongId = await app.service.saveOwnRecipe({
      id: "probe",
      source: probeRecipe("2.0.0").replace('id: "probe"', 'id: "anders"'),
      readme: "# Neu",
    });
    expect(wrongId.error).toContain("anders");
    expect(recipe("probe")).toMatchObject({
      origin: "own",
      version: "1.0.1",
      readme: "# Probe\n\nTest.",
    });
    expect((await app.service.getRecipeSource("probe")).source).toBe(before);
    expect(app.service.recipeErrors().map((e) => e.id)).not.toContain("probe");
  });

  it("legt den Vertrag in den Datenordner, ohne Importe aus dem Projekt", async () => {
    const contract = await readFile(join(dataDir, "src", "recipe", "contract.ts"), "utf8");
    expect(contract).toContain("export interface MailCodeOptions");
    expect(contract).not.toMatch(/from "\.\.?\//);
  });

  it("nennt bei einem Syntaxfehler Zeile und Spalte", async () => {
    const { error } = await app.service.saveOwnRecipe({
      id: "syntax",
      source:
        'import { defineApiRecipe } from "../../src/recipe/contract.ts";\nexport default defineApiRecipe({ id: , });\n',
    });
    expect(error).toMatch(/Zeile 2, Spalte \d+/);
  });

  it("lehnt Kennungen außerhalb des Ordners ab", async () => {
    await expect(app.service.saveOwnRecipe({ id: "../x", source: "x" })).rejects.toThrow(/Kennung/);
  });
});

describe("Zugang zu Entwicklung", () => {
  const request = async (method: string, path: string, token?: string, body?: unknown) => {
    const response = await app.app.request(`http://localhost${path}`, {
      method,
      headers: {
        host: "localhost",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body ? { "content-type": "application/json" } : {}),
        accept: "application/json, text/event-stream",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    return { status: response.status, json: text ? JSON.parse(text) : null };
  };
  const token = async (scopes: string[]) =>
    (await request("POST", "/api/v1/settings/access/tokens", undefined, { name: "t", scopes })).json
      .token as string;
  const toolNames = async (t: string) =>
    (
      await request("POST", "/api/mcp", t, { jsonrpc: "2.0", id: 1, method: "tools/list" })
    ).json.result.tools.map((w: { name: string }) => w.name) as string[];

  it("MCP-Werkzeuge zum Entwickeln nur mit dem Recht „develop“; Löschen nie mit Token", async () => {
    await request("PUT", "/api/v1/settings/access", undefined, { enabled: true });
    const readToken = await token(["read"]);
    const developToken = await token(["develop"]);
    expect(await toolNames(readToken)).not.toContain("recipe_save");
    expect(await toolNames(developToken)).toEqual(
      expect.arrayContaining([
        "recipe_guide",
        "recipe_save",
        "recipe_test",
        "portal_open",
        "portal_network",
      ]),
    );
    expect(await toolNames(developToken)).not.toContain("invoices");

    const guide = await request("POST", "/api/mcp", developToken, {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "recipe_guide", arguments: {} },
    });
    const content = JSON.parse(guide.json.result.content[0].text);
    expect(content.contractTs).toContain("defineBrowserRecipe");
    expect(content.guide).toContain("captcha");
    expect(content.guide).toContain("How to build a recipe with Abgeholt");
    // Erst der Mailweg, dann API, dann Browser (#162)
    const order = ["Check e-mail first", "defineApiRecipe", "defineBrowserRecipe"];
    const positions = order.map((text) => content.guide.indexOf(text));
    expect(positions).not.toContain(-1);
    expect(positions).toEqual(positions.toSorted((a, b) => a - b));

    const tested = await request("POST", "/api/mcp", developToken, {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "recipe_test", arguments: { id: "probe" } },
    });
    const testRun = JSON.parse(tested.json.result.content[0].text);
    expect(testRun.hint).toBe("Passed: invoices found and downloaded as files");

    expect((await request("GET", "/api/v1/recipes/probe/source", readToken)).json.source).toContain(
      "defineApiRecipe",
    );
    expect((await request("DELETE", "/api/v1/recipes/probe", developToken)).status).toBe(403);
    expect(recipe("probe")?.origin).toBe("own");
  });
});
