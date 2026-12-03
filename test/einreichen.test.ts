/**
 * Einreichen als Pull Request: Prüfung auf persönliche Daten, bestandener Testlauf des aktuellen Stands, Device Flow
 * und ein Commit mit recipe.ts und README.md im Fork, gegen ein nachgebautes GitHub. Nie mit einem Token.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.ts";
import { persoenlicheDaten } from "../src/server/service/einreichen.ts";
import { testDir, until } from "./helpers.ts";

const quelle = `import { defineApiRecipe } from "../../src/recipe/contract.ts";

export default defineApiRecipe({
  id: "probe",
  name: "Probe",
  version: "1.0.0",
  async listInvoices() {
    return [{ id: "P-1", date: "2026-11-01" }, { id: "P-2", date: "2026-10-01" }];
  },
  async download() {
    return { bytes: new TextEncoder().encode("%PDF-1.4\\n%x\\n") };
  },
});
`;

/** Nachgebautes GitHub: Device Flow (erst wartend, dann Token) und die Aufrufe für Fork, Commit und Pull Request */
const aufrufe: { methode: string; url: string; body: unknown; token: string | null }[] = [];
let tokenAbfragen = 0;
const github = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  const methode = init?.method ?? "GET";
  const body =
    typeof init?.body === "string" && init.body.startsWith("{")
      ? JSON.parse(init.body)
      : init?.body;
  const token = new Headers(init?.headers).get("authorization");
  aufrufe.push({ methode, url, body, token });
  const json = (daten: unknown, status = 200) => Response.json(daten, { status });
  if (url.endsWith("/login/device/code"))
    return json({
      device_code: "geraet",
      user_code: "ABCD-1234",
      verification_uri: "https://github.com/login/device",
      expires_in: 900,
      interval: 0,
    });
  if (url.endsWith("/login/oauth/access_token"))
    return json(
      ++tokenAbfragen < 2 ? { error: "authorization_pending" } : { access_token: "gho_geheim" },
    );
  if (url.endsWith("/user")) return json({ login: "nutzer" });
  if (url.includes("/forks")) return json({}, 202);
  if (url.endsWith("/repos/nutzer/abgeholt")) return json({ full_name: "nutzer/abgeholt" });
  if (url.endsWith("/git/ref/heads/main")) return json({ object: { sha: "basis" } });
  if (url.endsWith("/git/commits/basis")) return json({ tree: { sha: "baum-basis" } });
  if (url.endsWith("/git/refs") || url.includes("/git/refs/heads/")) return json({});
  if (url.endsWith("/git/trees")) return json({ sha: "baum" });
  if (url.endsWith("/git/commits")) return json({ sha: "commit" });
  if (url.endsWith("/pulls"))
    return json({ html_url: "https://github.com/Speicherstadt/abgeholt/pull/99" }, 201);
  return json({ message: "unbekannt" }, 404);
}) as typeof fetch;

let app: Awaited<ReturnType<typeof createApp>>;
let cleanup: () => Promise<void>;

beforeAll(async () => {
  const t = await testDir("einreichen");
  cleanup = t.cleanup;
  app = await createApp({
    dataDir: t.dir,
    recipesDir: "recipes",
    deliveryIntervalMs: 0,
    fetch: github,
  });
});

afterAll(async () => {
  await app.close();
  await cleanup();
});

describe("persoenlicheDaten", () => {
  it("findet eigene Rechnungsnummern, IBAN, E-Mail und lange Ziffernfolgen, nicht Code und Beispiele", () => {
    const text = [
      'const kunde = "max.muster@posteo.de";',
      'const iban = "DE89 3704 0044 0532 0130 00";',
      "await page.goto(`/rechnung/302-1234567-7654321`);",
      "const vertrag = 123456789012;",
      "await page.waitForTimeout(30_000); // noreply@portal.de, test@example.com",
    ].join("\n");
    const funde = persoenlicheDaten(text, ["302-1234567-7654321"]);
    expect(funde.map((f) => [f.zeile, f.art])).toEqual([
      [1, "E-Mail-Adresse"],
      [2, "IBAN"],
      [3, "Rechnungsnummer aus deinem Konto"],
      [4, "lange Ziffernfolge"],
    ]);
    // Nur angedeutet, nie die ganze Nummer
    expect(funde[2]!.text).toBe("302…21");
  });

  it("findet eine IBAN auch ohne Leerzeichen, deren letzte Gruppe kürzer ist", () => {
    const funde = persoenlicheDaten('const iban = "DE29100100100987654321";');
    expect(funde.map((f) => f.art)).toEqual(["IBAN"]);
  });
});

describe("Einreichen", () => {
  it("verlangt README und einen bestandenen Testlauf des aktuellen Stands", async () => {
    await app.service.saveOwnRecipe({ id: "probe", quelle });
    await expect(app.service.startSubmission("probe", { fundeGeprueft: false })).rejects.toThrow(
      /README/,
    );
    await app.service.saveOwnRecipe({ id: "probe", quelle, readme: "# Probe\n\nTest." });
    await expect(app.service.startSubmission("probe", { fundeGeprueft: false })).rejects.toThrow(
      /testen/,
    );
    expect((await app.service.testRecipe("probe")).status).toBe("ok");
    expect((await app.service.getSubmission("probe")).testlauf).toMatchObject({
      gefunden: 2,
      proben: 2,
    });
    // Geändert: der Testlauf gilt nicht mehr
    await app.service.saveOwnRecipe({
      id: "probe",
      quelle: quelle.replace("1.0.0", "1.0.1"),
      readme: "# Probe\n\nTest.",
    });
    expect((await app.service.getSubmission("probe")).testlauf).toBeNull();
    await app.service.testRecipe("probe");
  });

  it("meldet sich per Code an, legt Fork, Commit und Pull Request an und vergisst das Token", async () => {
    const start = await app.service.startSubmission("probe", { fundeGeprueft: false });
    expect(start.einreichung).toMatchObject({ status: "code", code: "ABCD-1234" });
    const fertig = await until(
      () => app.service.getSubmission("probe"),
      (s) => s.einreichung?.status === "fertig" || s.einreichung?.status === "fehler",
    );
    expect(fertig.einreichung).toEqual({
      status: "fertig",
      pr: "https://github.com/Speicherstadt/abgeholt/pull/99",
    });

    const baum = aufrufe.find((a) => a.url.endsWith("/repos/nutzer/abgeholt/git/trees"))!.body as {
      base_tree: string;
      tree: { path: string; content: string }[];
    };
    expect(baum.base_tree).toBe("baum-basis");
    expect(baum.tree.map((t) => t.path)).toEqual([
      "recipes/probe/recipe.ts",
      "recipes/probe/README.md",
    ]);
    expect(baum.tree[0]!.content).toContain('version: "1.0.1"');
    const pr = aufrufe.find((a) => a.url.endsWith("/repos/Speicherstadt/abgeholt/pulls"))!.body as {
      title: string;
      head: string;
      body: string;
    };
    expect(pr.title).toBe("Rezept: Probe");
    expect(pr.head).toMatch(/^nutzer:rezept-probe-/);
    expect(pr.body).toContain("2 Rechnungen gefunden");
    // Das Token geht nur an GitHub und steht nirgends im Stand
    expect(
      aufrufe
        .filter((a) => a.token === "Bearer gho_geheim")
        .every((a) => a.url.startsWith("https://api.github.com/")),
    ).toBe(true);
    expect(JSON.stringify(await app.service.getSubmission("probe"))).not.toContain("gho_geheim");
  });

  it("ist mit einem API-Token nicht erreichbar", async () => {
    await app.service.setAccessEnabled(true);
    const { token } = await app.service.createAccessToken({
      name: "t",
      scopes: ["lesen", "abrufen", "entwickeln"],
    });
    for (const methode of ["GET", "POST"]) {
      const r = await app.app.request("http://localhost/api/v1/recipes/probe/submission", {
        method: methode,
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: methode === "POST" ? JSON.stringify({ fundeGeprueft: true }) : undefined,
      });
      expect(r.status).toBe(403);
    }
  });
});
