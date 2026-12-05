/**
 * Eigene Rezepte im Datenordner, flach unter ihrer Kennung (recipes/<id>/recipe.ts und README.md, im Repo dagegen
 * recipes/<land>/<name>/): Sie importieren den Vertrag über ../../src/recipe/contract.ts, den Abgeholt dafür in den
 * Datenordner legt; der Quelltext eines eingebauten Rezepts kommt darum mit diesem Pfad heraus. Sie überdecken ein
 * eingebautes Rezept gleicher Kennung (Reparatur) und werden ohne Neustart neu geladen. Ein eigenes Rezept läuft mit den
 * Rechten der App; darum dürfen nur die Oberfläche und Tokens mit dem Recht `develop` sie anlegen.
 * Teil von createService (../service.ts).
 */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadOwnRecipeFolders } from "../../recipe/loader.ts";
import { recipePathFromId, toOwnRecipeSource } from "../../recipe/recipe-path.ts";
import { getEmbedded } from "../embedded.ts";
import { type Ctx, ServiceError } from "./context.ts";

const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;

const ownRecipesDir = (c: Ctx) => join(c.dataDir, "recipes");

/** Der Vertrag, den eigene Rezepte importieren: in der App eingebettet, sonst aus dem Repo */
export async function contractSource(): Promise<string> {
  return (
    getEmbedded()?.contract ??
    (await readFile(fileURLToPath(new URL("../../recipe/contract.ts", import.meta.url)), "utf8"))
  );
}

/** Lädt die eigenen Rezepte (neu) und legt sie über die eingebauten */
export async function loadOwnRecipes(c: Ctx) {
  const contractFile = join(c.dataDir, "src", "recipe", "contract.ts");
  await mkdir(join(c.dataDir, "src", "recipe"), { recursive: true });
  await writeFile(contractFile, await contractSource());
  const { recipes, errors } = await loadOwnRecipeFolders(ownRecipesDir(c));
  for (const id of c.state.own) {
    const builtIn = c.builtIn.get(id);
    if (builtIn) c.recipes.set(id, builtIn);
    else c.recipes.delete(id);
  }
  c.state.own = new Set(recipes.keys());
  for (const [id, loaded] of recipes) c.recipes.set(id, loaded);
  c.state.ownErrors = errors;
  return { loaded: [...recipes.keys()], errors };
}

function checkId(id: string) {
  if (!ID_PATTERN.test(id))
    throw new ServiceError(
      400,
      "recipe_id_invalid",
      "Kennung: Kleinbuchstaben, Ziffern und -, etwa stadtwerke-ulm-de",
    );
}

/**
 * Quelltext eines Rezepts: eigenes aus dem Datenordner, sonst das eingebaute, mit dem Import des Vertrags wie im
 * Datenordner, damit es sich unverändert als eigenes speichern lässt (Reparatur)
 */
export async function getRecipeSource(c: Ctx, id: string) {
  checkId(id);
  if (c.state.own.has(id) || c.state.ownErrors.some((e) => e.id === id)) {
    const folder = join(ownRecipesDir(c), id);
    return {
      id,
      origin: "own" as const,
      source: await readFile(join(folder, "recipe.ts"), "utf8"),
      readme: await readFile(join(folder, "README.md"), "utf8").catch(() => null),
    };
  }
  if (!c.builtIn.has(id))
    throw new ServiceError(404, "recipe_not_found", `Kein Rezept „${id}“`, {
      params: { id },
    });
  const embedded = getEmbedded()?.recipes.find((r) => r.id === id);
  const folder = resolve(c.options.recipesDir ?? "recipes", recipePathFromId(id));
  return {
    id,
    origin: "builtin" as const,
    source: toOwnRecipeSource(
      embedded?.source ?? (await readFile(join(folder, "recipe.ts"), "utf8")),
    ),
    readme: c.builtIn.get(id)?.readme ?? null,
  };
}

/**
 * Speichert ein eigenes Rezept und lädt neu; ein Ladefehler kommt zurück, statt zu werfen. Lädt es nicht, bleibt der
 * Stand davor: die alte Fassung oder gar kein Ordner, damit kein kaputtes Rezept liegen bleibt.
 */
export async function saveOwnRecipe(
  c: Ctx,
  input: { id: string; source: string; readme?: string | null },
) {
  checkId(input.id);
  if (input.source.length > 200_000)
    throw new ServiceError(400, "recipe_source_too_large", "recipe.ts ist zu groß");
  const folder = join(ownRecipesDir(c), input.id);
  const previous = await readFiles(folder);
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, "recipe.ts"), input.source);
  if (input.readme != null) await writeFile(join(folder, "README.md"), input.readme);
  await loadOwnRecipes(c);
  const loadError = c.state.ownErrors.find((e) => e.id === input.id)?.message ?? null;
  if (loadError !== null) {
    await restoreFiles(folder, previous);
    await loadOwnRecipes(c);
  }
  return { id: input.id, loaded: loadError === null, error: loadError };
}

const RECIPE_FILES = ["recipe.ts", "README.md"] as const;

async function readFiles(folder: string) {
  const read = (file: string) => readFile(join(folder, file), "utf8").catch(() => null);
  return Object.fromEntries(
    await Promise.all(RECIPE_FILES.map(async (d) => [d, await read(d)] as const)),
  ) as Record<(typeof RECIPE_FILES)[number], string | null>;
}

async function restoreFiles(folder: string, previous: Awaited<ReturnType<typeof readFiles>>) {
  if (previous["recipe.ts"] === null) return rm(folder, { recursive: true, force: true });
  for (const d of RECIPE_FILES) {
    const content = previous[d];
    if (content === null) await rm(join(folder, d), { force: true });
    else await writeFile(join(folder, d), content);
  }
}

export async function deleteOwnRecipe(c: Ctx, id: string) {
  checkId(id);
  if (!c.state.own.has(id) && !c.state.ownErrors.some((e) => e.id === id))
    throw new ServiceError(404, "own_recipe_not_found", `Kein eigenes Rezept „${id}“`, {
      params: { id },
    });
  await rm(join(ownRecipesDir(c), id), { recursive: true, force: true });
  await loadOwnRecipes(c);
}
