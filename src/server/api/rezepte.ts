/** REST: Rezepte. Teil von createApi (../api.ts). */
import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";

import type { Service } from "../service.ts";
import { json, Recipe } from "./schemas.ts";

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

export function registerRezepte(api: OpenAPIHono, service: Service) {
  api.openapi(getRecipes, (c) =>
    c.json({ data: service.listRecipes(), errors: service.recipeErrors }, 200),
  );
}
