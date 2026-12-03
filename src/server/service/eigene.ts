/**
 * Eigene Rezepte im Datenordner (recipes/<id>/recipe.ts und README.md), gleich aufgebaut wie im Repo: Sie importieren
 * den Vertrag über ../../src/recipe/contract.ts, den Abgeholt dafür in den Datenordner legt. Sie überdecken ein
 * eingebautes Rezept gleicher Kennung (Reparatur) und werden ohne Neustart neu geladen. Ein eigenes Rezept läuft mit den
 * Rechten der App; darum dürfen nur die Oberfläche und Tokens mit dem Recht „entwickeln“ sie anlegen.
 * Teil von createService (../service.ts).
 */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadRecipes } from "../../recipe/loader.ts";
import { holeEingebettet } from "../eingebettet.ts";
import { type Ctx, ServiceError } from "./context.ts";

const KENNUNG = /^[a-z0-9][a-z0-9-]{0,63}$/;

const eigeneOrdner = (c: Ctx) => join(c.dataDir, "recipes");

/** Der Vertrag, den eigene Rezepte importieren: in der App eingebettet, sonst aus dem Repo */
export async function contractSource(): Promise<string> {
  return (
    holeEingebettet()?.vertrag ??
    (await readFile(fileURLToPath(new URL("../../recipe/contract.ts", import.meta.url)), "utf8"))
  );
}

/** Lädt die eigenen Rezepte (neu) und legt sie über die eingebauten */
export async function loadOwnRecipes(c: Ctx) {
  const ziel = join(c.dataDir, "src", "recipe", "contract.ts");
  await mkdir(join(c.dataDir, "src", "recipe"), { recursive: true });
  await writeFile(ziel, await contractSource());
  const { recipes, errors } = await loadRecipes(eigeneOrdner(c), { frisch: true });
  for (const id of c.state.eigene) {
    const eingebaut = c.eingebaut.get(id);
    if (eingebaut) c.recipes.set(id, eingebaut);
    else c.recipes.delete(id);
  }
  c.state.eigene = new Set(recipes.keys());
  for (const [id, loaded] of recipes) c.recipes.set(id, loaded);
  c.state.eigeneFehler = errors;
  return { geladen: [...recipes.keys()], fehler: errors };
}

function pruefeKennung(id: string) {
  if (!KENNUNG.test(id))
    throw new ServiceError(400, "Kennung: Kleinbuchstaben, Ziffern und -, etwa stadtwerke-xy");
}

/** Quelltext eines Rezepts: eigenes aus dem Datenordner, sonst das eingebaute */
export async function getRecipeSource(c: Ctx, id: string) {
  pruefeKennung(id);
  if (c.state.eigene.has(id) || c.state.eigeneFehler.some((e) => e.id === id)) {
    const ordner = join(eigeneOrdner(c), id);
    return {
      id,
      herkunft: "eigen" as const,
      quelle: await readFile(join(ordner, "recipe.ts"), "utf8"),
      readme: await readFile(join(ordner, "README.md"), "utf8").catch(() => null),
    };
  }
  if (!c.eingebaut.has(id)) throw new ServiceError(404, `Kein Rezept „${id}“`);
  const eingebettet = holeEingebettet()?.rezepte.find((r) => r.id === id);
  const ordner = resolve(c.options.recipesDir ?? "recipes", id);
  return {
    id,
    herkunft: "eingebaut" as const,
    quelle: eingebettet?.quelle ?? (await readFile(join(ordner, "recipe.ts"), "utf8")),
    readme: c.eingebaut.get(id)?.readme ?? null,
  };
}

/**
 * Speichert ein eigenes Rezept und lädt neu; ein Ladefehler kommt zurück, statt zu werfen. Lädt es nicht, bleibt der
 * Stand davor: die alte Fassung oder gar kein Ordner, damit kein kaputtes Rezept liegen bleibt.
 */
export async function saveOwnRecipe(
  c: Ctx,
  input: { id: string; quelle: string; readme?: string | null },
) {
  pruefeKennung(input.id);
  if (input.quelle.length > 200_000) throw new ServiceError(400, "recipe.ts ist zu groß");
  const ordner = join(eigeneOrdner(c), input.id);
  const vorher = await dateienLesen(ordner);
  await mkdir(ordner, { recursive: true });
  await writeFile(join(ordner, "recipe.ts"), input.quelle);
  if (input.readme != null) await writeFile(join(ordner, "README.md"), input.readme);
  await loadOwnRecipes(c);
  const fehler = c.state.eigeneFehler.find((e) => e.id === input.id)?.message ?? null;
  if (fehler !== null) {
    await dateienZurueck(ordner, vorher);
    await loadOwnRecipes(c);
  }
  return { id: input.id, geladen: fehler === null, fehler };
}

const DATEIEN = ["recipe.ts", "README.md"] as const;

async function dateienLesen(ordner: string) {
  const lesen = (datei: string) => readFile(join(ordner, datei), "utf8").catch(() => null);
  return Object.fromEntries(
    await Promise.all(DATEIEN.map(async (d) => [d, await lesen(d)] as const)),
  ) as Record<(typeof DATEIEN)[number], string | null>;
}

async function dateienZurueck(ordner: string, vorher: Awaited<ReturnType<typeof dateienLesen>>) {
  if (vorher["recipe.ts"] === null) return rm(ordner, { recursive: true, force: true });
  for (const d of DATEIEN) {
    const inhalt = vorher[d];
    if (inhalt === null) await rm(join(ordner, d), { force: true });
    else await writeFile(join(ordner, d), inhalt);
  }
}

export async function deleteOwnRecipe(c: Ctx, id: string) {
  pruefeKennung(id);
  if (!c.state.eigene.has(id) && !c.state.eigeneFehler.some((e) => e.id === id))
    throw new ServiceError(404, `Kein eigenes Rezept „${id}“`);
  await rm(join(eigeneOrdner(c), id), { recursive: true, force: true });
  await loadOwnRecipes(c);
}
