/**
 * Lädt die Rezepte: ein Ordner pro Portal unter recipes/, darin recipe.ts mit dem Rezept als
 * Default-Export. Keine zentrale Liste.
 */
import { readdir, readFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { z } from "zod";
import type { Recipe } from "./contract.ts";

const fn = z.custom<(...args: never[]) => unknown>((v) => typeof v === "function", {
  message: "muss eine Funktion sein",
});

const recipeSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "nur Kleinbuchstaben, Ziffern und -"),
  name: z.string().min(1),
  version: z.string().regex(/^\d+\.\d+\.\d+$/, "semver, z. B. 1.0.0"),
  kind: z.enum(["api", "browser"]),
  secrets: z.array(z.object({ name: z.string().min(1), label: z.string().min(1) })).optional(),
  listInvoices: fn,
  download: fn,
  isLoggedIn: fn.optional(),
});

export interface LoadedRecipe {
  recipe: Recipe;
  /** Inhalt der README.md des Rezepts (Voraussetzungen, zuletzt geprüft), falls vorhanden. */
  readme: string | null;
}

export interface RecipeLoadError {
  id: string;
  message: string;
}

export async function loadRecipes(
  dir: string,
): Promise<{ recipes: Map<string, LoadedRecipe>; errors: RecipeLoadError[] }> {
  const recipes = new Map<string, LoadedRecipe>();
  const errors: RecipeLoadError[] = [];
  let entries: string[];
  try {
    entries = (await readdir(dir)).sort();
  } catch {
    return { recipes, errors };
  }
  for (const id of entries) {
    if (id.startsWith(".") || id.startsWith("_")) continue;
    const folder = resolve(dir, id);
    if (!(await stat(folder)).isDirectory()) continue;
    try {
      const recipe = await loadRecipe(folder, id);
      const readme = await readFile(join(folder, "README.md"), "utf8").catch(() => null);
      recipes.set(id, { recipe, readme });
    } catch (error) {
      errors.push({ id, message: error instanceof Error ? error.message : String(error) });
    }
  }
  return { recipes, errors };
}

async function loadRecipe(folder: string, id: string): Promise<Recipe> {
  return checkRecipe((await import(join(folder, "recipe.ts"))) as { default?: unknown }, id);
}

/**
 * Rezepte, die schon als Module vorliegen: in der App als eine Datei sind sie eingebaut (scripts/app.ts),
 * statt aus recipes/ geladen zu werden. Dieselben Prüfungen wie beim Laden aus dem Ordner.
 */
export function recipesFromModules(
  modules: { id: string; mod: { default?: unknown }; readme: string | null }[],
): { recipes: Map<string, LoadedRecipe>; errors: RecipeLoadError[] } {
  const recipes = new Map<string, LoadedRecipe>();
  const errors: RecipeLoadError[] = [];
  for (const { id, mod, readme } of modules) {
    try {
      recipes.set(id, { recipe: checkRecipe(mod, id), readme });
    } catch (error) {
      errors.push({ id, message: error instanceof Error ? error.message : String(error) });
    }
  }
  return { recipes, errors };
}

function checkRecipe(mod: { default?: unknown }, id: string): Recipe {
  const parsed = recipeSchema.safeParse(mod.default);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".") || "export"}: ${i.message}`);
    throw new Error(`recipe.ts ungültig: ${issues.join("; ")}`);
  }
  const recipe = mod.default as Recipe;
  if (recipe.id !== id) throw new Error(`id „${recipe.id}“ passt nicht zum Ordner „${id}“`);
  if (recipe.kind === "browser" && typeof recipe.isLoggedIn !== "function") {
    throw new Error("Browser-Rezepte brauchen isLoggedIn");
  }
  return recipe;
}
