/** Rezepte, wie die App sie geladen hat. Teil von createService (../service.ts). */
import type { Ctx } from "./context.ts";

export function listRecipes(c: Ctx) {
  const { recipes } = c;
  return [...recipes.values()].map(({ recipe, readme }) => ({
    id: recipe.id,
    name: recipe.name,
    version: recipe.version,
    kind: recipe.kind,
    secrets: recipe.secrets ?? [],
    /** Kann sich mit hinterlegten Zugangsdaten selbst anmelden */
    autoLogin: recipe.kind === "browser" && typeof recipe.login === "function",
    readme,
    /** eigen: im Datenordner, von dir oder deinem Agenten; überdeckt ein eingebautes gleicher Kennung */
    herkunft: (c.state.eigene.has(recipe.id) ? "eigen" : "eingebaut") as "eigen" | "eingebaut",
    hosts: recipe.hosts ?? [],
  }));
}

/** Ladefehler: eingebaute beim Start, eigene beim letzten Laden */
export function recipeErrors(c: Ctx) {
  return [...(c.options.recipeErrors ?? []), ...c.state.eigeneFehler];
}
