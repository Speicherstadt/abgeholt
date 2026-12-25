/** Läufe, die ein Absturz oder Neustart auf „running“ bzw. „waiting“ stehen ließ, werden beim Start beendet */
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.ts";
import { openDb } from "../src/server/db/index.ts";
import { accounts, runs } from "../src/server/db/schema.ts";
import { testDir } from "./helpers.ts";
import { emptyRecipe } from "./run-helpers.ts";

describe("Start der App", () => {
  it("setzt offene Läufe auf „failed“ mit übersetzbarem Code, fertige bleiben", async () => {
    const t = await testDir("interrupted");
    const db = openDb(join(t.dir, "abgeholt.db"));
    db.insert(accounts).values({ id: "a", recipeId: "beispiel", name: "Privat" }).run();
    for (const status of ["running", "waiting", "ok"] as const)
      db.insert(runs)
        .values({
          id: status,
          accountId: "a",
          recipeId: "beispiel",
          recipeVersion: "1.0.0",
          status,
          since: "2026-01-01",
          log: JSON.stringify(["→ Schritt"]),
        })
        .run();
    db.$client.close();

    const app = await createApp({
      dataDir: t.dir,
      recipesDir: "",
      recipes: {
        recipes: new Map([["beispiel", { recipe: emptyRecipe, readme: null }]]),
        errors: [],
      },
      deliveryIntervalMs: 0,
      now: () => new Date("2026-12-01T10:00:00Z"),
    });
    for (const id of ["running", "waiting"])
      expect(app.service.getRun(id)).toMatchObject({
        status: "failed",
        finishedAt: "2026-12-01T10:00:00.000Z",
        log: ["→ Schritt"],
        errors: [{ messageCode: "run_interrupted", message: expect.stringContaining("Aborted") }],
      });
    expect(app.service.getRun("ok")).toMatchObject({ status: "ok", errors: [], finishedAt: null });
    await app.close();
    await t.cleanup();
  });
});
