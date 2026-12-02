/** REST: Rezepte. Teil von createApi (../api.ts). */
import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";

import type { Service } from "../service.ts";
import { errors, idParam, json, Recipe } from "./schemas.ts";

const getRecipes = createRoute({
  method: "get",
  path: "/recipes",
  tags: ["Rezepte"],
  summary: "Rezepte auflisten (mit Ladefehlern)",
  responses: {
    200: json(
      z.object({
        data: z.array(Recipe),
        errors: z.array(z.object({ id: z.string(), message: z.string() })),
      }),
    ),
  },
});

const RecipeSource = z
  .object({
    id: z.string(),
    herkunft: z.enum(["eingebaut", "eigen"]),
    quelle: z.string().describe("Inhalt von recipe.ts"),
    readme: z.string().nullable(),
  })
  .openapi("RecipeSource");

const getRecipeSource = createRoute({
  method: "get",
  path: "/recipes/{id}/source",
  tags: ["Rezepte"],
  summary: "Quelltext und README eines Rezepts",
  request: { params: idParam },
  responses: { 200: json(RecipeSource), ...errors },
});

const deleteRecipe = createRoute({
  method: "delete",
  path: "/recipes/{id}",
  tags: ["Rezepte"],
  summary: "Eigenes Rezept löschen (ein überdecktes eingebautes gilt dann wieder)",
  request: { params: idParam },
  responses: { 204: { description: "Gelöscht" }, ...errors },
});

export function registerRezepte(api: OpenAPIHono, service: Service) {
  api.openapi(getRecipeSource, async (c) =>
    c.json(await service.getRecipeSource(c.req.valid("param").id), 200),
  );
  api.openapi(deleteRecipe, async (c) => {
    await service.deleteOwnRecipe(c.req.valid("param").id);
    return c.body(null, 204);
  });
  api.openapi(getRecipes, (c) =>
    c.json({ data: service.listRecipes(), errors: service.recipeErrors() }, 200),
  );
}
