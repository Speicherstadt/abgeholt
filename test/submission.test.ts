/**
 * Einreichen als Pull Request: Prüfung auf persönliche Daten, bestandener Testlauf des aktuellen Stands, Device Flow
 * und ein Commit mit recipe.ts und README.md im Fork, gegen ein nachgebautes GitHub. Nie mit einem Token.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.ts";
import { findPersonalData, prepareReadmeForRepo } from "../src/server/service/submission.ts";
import { testDir, until } from "./helpers.ts";

const recipeSource = `import { defineApiRecipe } from "../../src/recipe/contract.ts";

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
const calls: { method: string; url: string; body: unknown; token: string | null }[] = [];
let tokenPolls = 0;
const fakeGithub = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  const method = init?.method ?? "GET";
  const body =
    typeof init?.body === "string" && init.body.startsWith("{")
      ? JSON.parse(init.body)
      : init?.body;
  const token = new Headers(init?.headers).get("authorization");
  calls.push({ method, url, body, token });
  const json = (data: unknown, status = 200) => Response.json(data, { status });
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
      ++tokenPolls < 2 ? { error: "authorization_pending" } : { access_token: "gho_geheim" },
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
    fetch: fakeGithub,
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
    const findings = findPersonalData(text, ["302-1234567-7654321"]);
    expect(findings.map((f) => [f.line, f.kind])).toEqual([
      [1, "E-Mail-Adresse"],
      [2, "IBAN"],
      [3, "Rechnungsnummer aus deinem Konto"],
      [4, "lange Ziffernfolge"],
    ]);
    // Nur angedeutet, nie die ganze Nummer
    expect(findings[2]!.text).toBe("302…21");
  });

  it("findet eine IBAN auch ohne Leerzeichen, deren letzte Gruppe kürzer ist", () => {
    const findings = findPersonalData('const iban = "DE29100100100987654321";');
    expect(findings.map((f) => f.kind)).toEqual(["IBAN"]);
  });
});

describe("Einreichen", () => {
  it("verlangt README und einen bestandenen Testlauf des aktuellen Stands", async () => {
    await app.service.saveOwnRecipe({ id: "probe", source: recipeSource });
    await expect(app.service.startSubmission("probe", { findingsReviewed: false })).rejects.toThrow(
      /README/,
    );
    await app.service.saveOwnRecipe({
      id: "probe",
      source: recipeSource,
      readme: "# Probe\n\nTest.",
    });
    await expect(app.service.startSubmission("probe", { findingsReviewed: false })).rejects.toThrow(
      /testen/,
    );
    expect((await app.service.testRecipe("probe")).status).toBe("ok");
    expect((await app.service.getSubmission("probe")).testRun).toMatchObject({
      found: 2,
      samples: 2,
    });
    // Geändert: der Testlauf gilt nicht mehr
    await app.service.saveOwnRecipe({
      id: "probe",
      source: recipeSource.replace("1.0.0", "1.0.1"),
      readme: "# Probe\n\nTest.",
    });
    expect((await app.service.getSubmission("probe")).testRun).toBeNull();
    await app.service.testRecipe("probe");
  });

  it("meldet sich per Code an, legt Fork, Commit und Pull Request an und vergisst das Token", async () => {
    const started = await app.service.startSubmission("probe", { findingsReviewed: false });
    expect(started.state).toMatchObject({ status: "code", code: "ABCD-1234" });
    const done = await until(
      () => app.service.getSubmission("probe"),
      (s) => s.state?.status === "done" || s.state?.status === "error",
    );
    expect(done.state).toEqual({
      status: "done",
      pr: "https://github.com/Speicherstadt/abgeholt/pull/99",
    });

    const tree = calls.find((a) => a.url.endsWith("/repos/nutzer/abgeholt/git/trees"))!.body as {
      base_tree: string;
      tree: { path: string; content: string }[];
    };
    expect(tree.base_tree).toBe("baum-basis");
    // Im Repo liegt ein Rezept ohne Land unter recipes/global/, eine Ebene tiefer als im Datenordner
    expect(tree.tree.map((t) => t.path)).toEqual([
      "recipes/global/probe/recipe.ts",
      "recipes/global/probe/README.md",
    ]);
    expect(tree.tree[0]!.content).toContain('version: "1.0.1"');
    expect(tree.tree[0]!.content).toContain(
      'import { defineApiRecipe } from "../../../src/recipe/contract.ts";',
    );
    expect(tree.tree[0]!.content.endsWith("\n")).toBe(true);
    expect(tree.tree[1]!.content).toMatch(/\n\nLast checked: \d{4}-\d{2}-\d{2}\n$/);
    const pr = calls.find((a) => a.url.endsWith("/repos/Speicherstadt/abgeholt/pulls"))!.body as {
      title: string;
      head: string;
      body: string;
    };
    expect(pr.title).toBe("Rezept: Probe");
    expect(pr.head).toMatch(/^nutzer:recipe-probe-/);
    expect(pr.body).toContain("2 Rechnungen gefunden");
    // Das Token geht nur an GitHub und steht nirgends im Stand
    expect(
      calls
        .filter((a) => a.token === "Bearer gho_geheim")
        .every((a) => a.url.startsWith("https://api.github.com/")),
    ).toBe(true);
    expect(JSON.stringify(await app.service.getSubmission("probe"))).not.toContain("gho_geheim");
  });

  it("legt ein deutsches Rezept unter recipes/de/<name>/ ab", async () => {
    const id = "probe-de";
    await app.service.saveOwnRecipe({
      id,
      source: recipeSource.replace('id: "probe"', `id: "${id}"`).trimEnd(),
      readme: "# Probe\n\nTest.",
    });
    await app.service.testRecipe(id);
    calls.length = 0;
    await app.service.startSubmission(id, { findingsReviewed: false });
    const done = await until(
      () => app.service.getSubmission(id),
      (s) => s.state?.status === "done" || s.state?.status === "error",
    );
    expect(done.state?.status).toBe("done");
    const tree = calls.find((a) => a.url.endsWith("/repos/nutzer/abgeholt/git/trees"))!.body as {
      tree: { path: string; content: string }[];
    };
    expect(tree.tree.map((t) => t.path)).toEqual([
      "recipes/de/probe/recipe.ts",
      "recipes/de/probe/README.md",
    ]);
    expect(tree.tree[0]!.content.endsWith("\n")).toBe(true);
    expect(tree.tree[1]!.content).toMatch(/\n\nZuletzt geprüft: \d{4}-\d{2}-\d{2}\n$/);
  });

  it("ergänzt die Prüfzeile der README nur, wenn sie fehlt", () => {
    expect(prepareReadmeForRepo("# Probe\n\nText.", "probe-de", "2026-12-05")).toBe(
      "# Probe\n\nText.\n\nZuletzt geprüft: 2026-12-05\n",
    );
    expect(prepareReadmeForRepo("# Probe\n\nText.", "probe", "2026-12-05")).toBe(
      "# Probe\n\nText.\n\nLast checked: 2026-12-05\n",
    );
    expect(
      prepareReadmeForRepo("# Probe\n\nZuletzt geprüft: 2026-11-01", "probe-de", "2026-12-05"),
    ).toBe("# Probe\n\nZuletzt geprüft: 2026-11-01\n");
    expect(prepareReadmeForRepo("# Probe\n\nText.", "probe-uk", "2026-12-05")).toBe(
      "# Probe\n\nText.\n",
    );
  });

  it("ist mit einem API-Token nicht erreichbar", async () => {
    await app.service.setAccessEnabled(true);
    const { token } = await app.service.createAccessToken({
      name: "t",
      scopes: ["read", "fetch", "develop"],
    });
    for (const method of ["GET", "POST"]) {
      const r = await app.app.request("http://localhost/api/v1/recipes/probe/submission", {
        method,
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: method === "POST" ? JSON.stringify({ findingsReviewed: true }) : undefined,
      });
      expect(r.status).toBe(403);
    }
  });
});
