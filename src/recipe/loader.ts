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
  hosts: z.array(z.string().min(1)).optional(),
});

export interface LoadedRecipe {
  recipe: Recipe;
  /** Inhalt der README.md des Rezepts (Voraussetzungen, „Last checked“ bzw. „Zuletzt geprüft“), falls vorhanden. */
  readme: string | null;
}

export interface RecipeLoadError {
  id: string;
  message: string;
}

/**
 * `fresh`: eigene Rezepte im Datenordner, die sich zur Laufzeit ändern. Sie werden jedes Mal neu geladen (Bun hält
 * Module sonst im Speicher) und dürfen nur importieren, was ein Rezept im Repo darf: den Vertrag und Typen aus
 * playwright. Das ist keine Sandbox (ein Rezept läuft mit den Rechten der App), sondern hält sie einreichbar.
 */
export async function loadRecipes(
  dir: string,
  options: { fresh?: boolean } = {},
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
      const recipe = await loadRecipe(folder, id, options.fresh === true);
      const readme = await readFile(join(folder, "README.md"), "utf8").catch(() => null);
      recipes.set(id, { recipe, readme });
    } catch (error) {
      errors.push({ id, message: error instanceof Error ? error.message : String(error) });
    }
  }
  return { recipes, errors };
}

let loadCount = 0;

async function loadRecipe(folder: string, id: string, fresh: boolean): Promise<Recipe> {
  const file = join(folder, "recipe.ts");
  if (!fresh) return checkRecipe((await import(file)) as { default?: unknown }, id);
  const source = await readFile(file, "utf8");
  checkSyntax(source);
  const forbidden = forbiddenImports(source);
  if (forbidden.length > 0)
    throw new Error(
      `recipe.ts importiert ${forbidden.map((v) => `„${v}“`).join(", ")}; erlaubt sind nur der Vertrag (../../src/recipe/contract.ts) und Typen aus playwright`,
    );
  // Jede Fassung unter eigener Adresse, auch zwei Speichern in derselben Millisekunde
  loadCount++;
  return checkRecipe(
    (await import(`${file}?t=${Date.now()}-${loadCount}`)) as { default?: unknown },
    id,
  );
}

/** Syntaxfehler mit Zeile und Spalte, damit ein Agent die Stelle findet (der Import nennt nur die Meldung) */
function checkSyntax(source: string) {
  try {
    new Bun.Transpiler({ loader: "ts" }).transformSync(source);
  } catch (error) {
    const failure = error as {
      message?: string;
      position?: { line: number; column: number } | null;
    };
    const location = failure.position
      ? ` (recipe.ts, Zeile ${failure.position.line}, Spalte ${failure.position.column})`
      : "";
    throw new Error(`${failure.message ?? String(error)}${location}`);
  }
}

/** Imports, die ein Rezept nicht haben darf (wie scripts/modulgrenzen.ts für recipes/) */
function forbiddenImports(source: string): string[] {
  const pattern =
    /(?:^|\n)\s*(?:import|export)\s+(type\s+)?(?:[^"';]*?\s+from\s+)?["']([^"']+)["']|import\(\s*([^)]*)\)|\brequire\(\s*([^)]*)\)/g;
  const found: string[] = [];
  for (const m of source.matchAll(pattern)) {
    if (m[3] !== undefined || m[4] !== undefined) {
      found.push((m[3] ?? m[4] ?? "").trim() || "import()");
      continue;
    }
    const target = m[2] ?? "";
    if (target === "../../src/recipe/contract.ts") continue;
    if (target === "playwright" && m[1]) continue;
    found.push(target);
  }
  return found;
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
