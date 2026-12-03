/**
 * Eigene Rezepte im Datenordner: speichern und sofort laden, ein eingebautes überdecken und wiederherstellen, nur die
 * Imports eines Repo-Rezepts, Testlauf ohne Speichern; über MCP und REST nur mit dem Recht „entwickeln“.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.ts";
import { testDir } from "./helpers.ts";

const PDF = new TextEncoder().encode("%PDF-1.4\n% Probe\n");

/** Ein API-Rezept wie im Repo, gegen einen ausgedachten Dienst */
const probe = (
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

const rezept = (id: string) => app.service.listRecipes().find((r) => r.id === id);

describe("Eigene Rezepte", () => {
  it("speichert, lädt sofort und lädt eine neue Fassung ohne Neustart", async () => {
    expect(await app.service.saveOwnRecipe({ id: "probe", quelle: probe("1.0.0") })).toEqual({
      id: "probe",
      geladen: true,
      fehler: null,
    });
    expect(rezept("probe")).toMatchObject({
      herkunft: "eigen",
      version: "1.0.0",
      hosts: ["api.probe.test"],
    });
    await app.service.saveOwnRecipe({
      id: "probe",
      quelle: probe("1.0.1"),
      readme: "# Probe\n\nTest.",
    });
    expect(rezept("probe")).toMatchObject({ version: "1.0.1", readme: "# Probe\n\nTest." });
    expect((await app.service.getRecipeSource("probe")).quelle).toContain('version: "1.0.1"');
  });

  it("Testlauf listet und lädt zwei zur Probe, speichert aber nichts", async () => {
    const test = await app.service.testRecipe("probe");
    expect(test.status).toBe("ok");
    expect(test.gefunden).toBe(3);
    expect(test.rechnungen[0]).toMatchObject({ id: "P-3", datum: "2026-11-01", betrag: 4.99 });
    expect(test.proben).toHaveLength(2);
    expect(test.proben[0]).toMatchObject({ art: "pdf" });
    expect(app.service.listInvoices({}).total).toBe(0);
  });

  it("überdeckt ein eingebautes Rezept; gelöscht gilt wieder das eingebaute", async () => {
    const eingebaut = rezept("cloudflare")!;
    const quelle = (await app.service.getRecipeSource("cloudflare")).quelle.replace(
      /version: "[^"]+"/,
      'version: "9.9.9"',
    );
    await app.service.saveOwnRecipe({ id: "cloudflare", quelle });
    expect(rezept("cloudflare")).toMatchObject({ herkunft: "eigen", version: "9.9.9" });
    await app.service.deleteOwnRecipe("cloudflare");
    expect(rezept("cloudflare")).toMatchObject({
      herkunft: "eingebaut",
      version: eingebaut.version,
    });
  });

  it("lädt nur mit den Imports eines Repo-Rezepts", async () => {
    const fs = await app.service.saveOwnRecipe({
      id: "boese",
      quelle: probe("1.0.0", 'import { readFileSync } from "node:fs";\n').replace(
        'id: "probe"',
        'id: "boese"',
      ),
    });
    expect(fs.geladen).toBe(false);
    expect(fs.fehler).toContain("node:fs");
    const dynamisch = await app.service.saveOwnRecipe({
      id: "boese",
      quelle: probe("1.0.0")
        .replace('id: "probe"', 'id: "boese"')
        .replace(
          "async download(",
          'async x() { await import("node:child_process"); },\n  async download(',
        ),
    });
    expect(dynamisch.fehler).toContain("node:child_process");
    expect(rezept("boese")).toBeUndefined();
  });

  it("behält ein Rezept, das nicht lädt, nicht: kein Ladefehler bleibt, die alte Fassung gilt weiter", async () => {
    const neu = await app.service.saveOwnRecipe({ id: "kaputt", quelle: "export default {" });
    expect(neu.geladen).toBe(false);
    expect(neu.fehler).toBeTruthy();
    expect(app.service.recipeErrors().map((e) => e.id)).not.toContain("kaputt");
    await expect(app.service.getRecipeSource("kaputt")).rejects.toThrow(/Kein Rezept/);

    const vorher = (await app.service.getRecipeSource("probe")).quelle;
    const falsch = await app.service.saveOwnRecipe({
      id: "probe",
      quelle: probe("2.0.0").replace('id: "probe"', 'id: "anders"'),
      readme: "# Neu",
    });
    expect(falsch.fehler).toContain("anders");
    expect(rezept("probe")).toMatchObject({
      herkunft: "eigen",
      version: "1.0.1",
      readme: "# Probe\n\nTest.",
    });
    expect((await app.service.getRecipeSource("probe")).quelle).toBe(vorher);
    expect(app.service.recipeErrors().map((e) => e.id)).not.toContain("probe");
  });

  it("legt den Vertrag in den Datenordner, ohne Importe aus dem Projekt", async () => {
    const vertrag = await readFile(join(dataDir, "src", "recipe", "contract.ts"), "utf8");
    expect(vertrag).toContain("export interface MailCodeOptions");
    expect(vertrag).not.toMatch(/from "\.\.?\//);
  });

  it("nennt bei einem Syntaxfehler Zeile und Spalte", async () => {
    const { fehler } = await app.service.saveOwnRecipe({
      id: "syntax",
      quelle:
        'import { defineApiRecipe } from "../../src/recipe/contract.ts";\nexport default defineApiRecipe({ id: , });\n',
    });
    expect(fehler).toMatch(/Zeile 2, Spalte \d+/);
  });

  it("lehnt Kennungen außerhalb des Ordners ab", async () => {
    await expect(app.service.saveOwnRecipe({ id: "../x", quelle: "x" })).rejects.toThrow(/Kennung/);
  });
});

describe("Zugang zu Entwicklung", () => {
  const anfrage = async (method: string, path: string, token?: string, body?: unknown) => {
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
    (await anfrage("POST", "/api/v1/settings/access/tokens", undefined, { name: "t", scopes })).json
      .token as string;
  const werkzeuge = async (t: string) =>
    (
      await anfrage("POST", "/api/mcp", t, { jsonrpc: "2.0", id: 1, method: "tools/list" })
    ).json.result.tools.map((w: { name: string }) => w.name) as string[];

  it("MCP-Werkzeuge zum Entwickeln nur mit dem Recht „entwickeln“; Löschen nie mit Token", async () => {
    await anfrage("PUT", "/api/v1/settings/access", undefined, { enabled: true });
    const lesen = await token(["lesen"]);
    const entwickeln = await token(["entwickeln"]);
    expect(await werkzeuge(lesen)).not.toContain("rezept_speichern");
    expect(await werkzeuge(entwickeln)).toEqual(
      expect.arrayContaining([
        "rezept_anleitung",
        "rezept_speichern",
        "rezept_testen",
        "portal_oeffnen",
        "portal_netzwerk",
      ]),
    );
    expect(await werkzeuge(entwickeln)).not.toContain("rechnungen");

    const anleitung = await anfrage("POST", "/api/mcp", entwickeln, {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "rezept_anleitung", arguments: {} },
    });
    const inhalt = JSON.parse(anleitung.json.result.content[0].text);
    expect(inhalt.contractTs).toContain("defineBrowserRecipe");
    expect(inhalt.anleitung).toContain("Captcha");

    expect((await anfrage("GET", "/api/v1/recipes/probe/source", lesen)).json.quelle).toContain(
      "defineApiRecipe",
    );
    expect((await anfrage("DELETE", "/api/v1/recipes/probe", entwickeln)).status).toBe(403);
    expect(rezept("probe")?.herkunft).toBe("eigen");
  });
});
