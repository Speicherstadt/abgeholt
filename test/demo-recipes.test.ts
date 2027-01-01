/**
 * Der Katalog der Demo (src/ui/demo/data.ts) liest die Rezepte aus dem Quelltext: Name, Version und hosts müssen
 * dieselben sein, die der Server beim Laden der Rezepte sieht (#187). Aus den hosts kommt der Vorschlag für den Verweis.
 */
import { describe, expect, it } from "vitest";
import { loadRecipes } from "../src/recipe/loader.ts";
import { defaultLoginMethod, offeredLoginMethods } from "../src/recipe/login-methods.ts";
import { recipes } from "../src/ui/demo/data.ts";

describe("Rezepte der Demo", () => {
  it("haben Name, Version und hosts wie die geladenen Rezepte", async () => {
    const loaded = await loadRecipes("recipes");
    expect(loaded.errors).toEqual([]);
    const pick = (r: { id: string; name: string; version: string; hosts?: string[] }) => ({
      id: r.id,
      name: r.name,
      version: r.version,
      hosts: r.hosts ?? [],
    });
    const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);
    expect(recipes.map(pick).sort(byId)).toEqual(
      [...loaded.recipes.values()].map((r) => pick(r.recipe)).sort(byId),
    );
  });

  it("nennen dieselben Anmeldewege und dieselbe Vorgabe wie die geladenen Rezepte", async () => {
    const loaded = await loadRecipes("recipes");
    for (const demo of recipes) {
      const offered = offeredLoginMethods(loaded.recipes.get(demo.id)!.recipe);
      expect(demo, demo.id).toMatchObject({
        loginMethods: offered,
        defaultLoginMethod: defaultLoginMethod(offered)?.method ?? null,
      });
    }
  });
});
