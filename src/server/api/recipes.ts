/** REST: Rezepte. Teil von createApi (../api.ts). */
import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";

import type { Service } from "../service.ts";
import { body, errors, idParam, json, Recipe } from "./schemas.ts";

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

const Submission = z
  .object({
    id: z.string(),
    reparatur: z.boolean().describe("Überdeckt ein eingebautes Rezept"),
    titel: z.string().describe("Titel des Pull Requests"),
    funde: z.array(
      z.object({ datei: z.string(), zeile: z.number().int(), art: z.string(), text: z.string() }),
    ),
    readme: z.boolean(),
    testlauf: z
      .object({ am: z.string(), gefunden: z.number().int(), proben: z.number().int() })
      .nullable()
      .describe("Bestandener Testlauf des aktuellen Stands"),
    einreichung: z
      .object({
        status: z.enum(["code", "laeuft", "fertig", "fehler"]),
        code: z.string().optional(),
        adresse: z.string().optional(),
        bis: z.string().optional(),
        schritt: z.string().optional(),
        pr: z.string().optional(),
        meldung: z.string().optional(),
      })
      .nullable(),
  })
  .openapi("RecipeSubmission");

const getSubmissionRoute = createRoute({
  method: "get",
  path: "/recipes/{id}/submission",
  tags: ["Rezepte"],
  summary: "Einreichen als Pull Request: Prüfung, Testlauf und Stand",
  request: { params: idParam },
  responses: { 200: json(Submission), ...errors },
});

const postSubmissionRoute = createRoute({
  method: "post",
  path: "/recipes/{id}/submission",
  tags: ["Rezepte"],
  summary: "Einreichen starten: Code für die Anmeldung bei GitHub (nur aus der Oberfläche)",
  request: {
    params: idParam,
    ...body(z.object({ fundeGeprueft: z.boolean() }).strict().openapi("RecipeSubmissionInput")),
  },
  responses: { 200: json(Submission), ...errors },
});

const postTestRoute = createRoute({
  method: "post",
  path: "/recipes/{id}/test",
  tags: ["Rezepte"],
  summary: "Testlauf eines Rezepts: listen und bis zu zwei zur Probe laden, nichts speichern",
  request: {
    params: idParam,
    ...body(
      z.object({ konto: z.string().nullable().optional() }).strict().openapi("RecipeTestInput"),
    ),
  },
  responses: {
    200: json(
      z
        .object({
          status: z.string(),
          hinweis: z.string(),
          gefunden: z.number().int(),
          proben: z.array(
            z.object({ id: z.string(), art: z.string(), bytes: z.number().int() }).passthrough(),
          ),
          fehler: z.array(z.string()),
          protokoll: z.array(z.string()),
        })
        .passthrough()
        .openapi("RecipeTest"),
    ),
    ...errors,
  },
});

export function registerRecipes(api: OpenAPIHono, service: Service) {
  api.openapi(getRecipeSource, async (c) =>
    c.json(await service.getRecipeSource(c.req.valid("param").id), 200),
  );
  api.openapi(getSubmissionRoute, async (c) =>
    c.json(await service.getSubmission(c.req.valid("param").id), 200),
  );
  api.openapi(postSubmissionRoute, async (c) =>
    c.json(await service.startSubmission(c.req.valid("param").id, c.req.valid("json")), 200),
  );
  api.openapi(postTestRoute, async (c) =>
    c.json(
      await service.testRecipe(c.req.valid("param").id, { accountId: c.req.valid("json").konto }),
      200,
    ),
  );
  api.openapi(deleteRecipe, async (c) => {
    await service.deleteOwnRecipe(c.req.valid("param").id);
    return c.body(null, 204);
  });
  api.openapi(getRecipes, (c) =>
    c.json({ data: service.listRecipes(), errors: service.recipeErrors() }, 200),
  );
}
