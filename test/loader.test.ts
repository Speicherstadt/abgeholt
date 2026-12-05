/** Laden der eingebauten Rezepte aus den Länderordnern: Kennung aus dem Pfad, gleich der id im Rezept. */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadRecipes } from "../src/recipe/loader.ts";
import { testDir } from "./helpers.ts";

const recipe = (id: string) => `export default {
  id: "${id}",
  name: "${id}",
  version: "1.0.0",
  kind: "api",
  async listInvoices() { return []; },
  async download() { return { bytes: new Uint8Array() }; },
};
`;

async function put(dir: string, folder: string, id: string) {
  await mkdir(join(dir, folder), { recursive: true });
  await writeFile(join(dir, folder, "recipe.ts"), recipe(id));
}

describe("Rezepte aus den Länderordnern laden", () => {
  it("bildet die Kennung aus dem Pfad und meldet, was nicht passt", async () => {
    const { dir, cleanup } = await testDir("loader");
    try {
      await put(dir, "de/probe", "probe-de");
      await put(dir, "uk/probe", "probe-uk");
      await put(dir, "global/probe", "probe");
      await put(dir, "de/falsch", "falsch");
      await put(dir, "global/doppelt-de", "doppelt-de");
      await put(dir, "flach-de", "flach-de");
      await writeFile(join(dir, "de", "README.md"), "kein Rezept");
      await writeFile(join(dir, "global", "probe", "README.md"), "# Probe");

      const { recipes, errors } = await loadRecipes(dir);
      expect([...recipes.keys()].sort()).toEqual(["probe", "probe-de", "probe-uk"]);
      expect(recipes.get("probe")?.readme).toBe("# Probe");
      expect(errors).toEqual([
        {
          id: "falsch-de",
          message: "id „falsch“ passt nicht zur Kennung „falsch-de“, die der Ordner vorgibt",
        },
        { id: "flach-de", message: expect.stringContaining("liegt in keinem Länderordner") },
        {
          id: "global/doppelt-de",
          message: expect.stringContaining("endet nicht auf ein Länderkürzel"),
        },
      ]);
    } finally {
      await cleanup();
    }
  });

  it("lädt alle Rezepte des Repos ohne Fehler", async () => {
    const { recipes, errors } = await loadRecipes(join(import.meta.dirname, "../recipes"));
    expect(errors).toEqual([]);
    expect([...recipes.keys()].sort()).toEqual([
      "aliexpress-de",
      "amazon-de",
      "bambulab-de",
      "bitwarden",
      "check24-de",
      "claude",
      "cloudflare",
      "ddownload-de",
      "ebay-de",
      "github",
      "google-de",
      "handyvertrag-de",
      "smartmobil-de",
      "temu-de",
      "tesla-de",
    ]);
  });
});
