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
  }));
}
