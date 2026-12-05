/**
 * Prüfung zu Issue #80, Schritt (a): Die deutsche Oberfläche zeigt nach der Übersetzung über den Code
 * denselben Satz wie bisher, als sie die deutsche `message` des Servers anzeigte.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defineApiRecipe } from "../src/recipe/contract.ts";
import { openDb } from "../src/server/db/index.ts";
import { loadCipher } from "../src/server/secrets.ts";
import { createService, type Service } from "../src/server/service.ts";
import { errorText } from "../src/ui/errors.ts";
import { testDir } from "./helpers.ts";

let release: () => void = () => {};
let released = Promise.resolve();

/** Ein Abruf, der wartet, bis der Test ihn freigibt */
const recipe = defineApiRecipe({
  id: "wartet",
  name: "Wartet",
  version: "1.0.0",
  async listInvoices() {
    await released;
    return [];
  },
  async download() {
    throw new Error("nicht gebraucht");
  },
});

/** Fehler, wie ihn die Oberfläche aus der Antwort der API baut (src/ui/api.ts) */
const asApiError = (error: { message: string }) =>
  Object.assign(new Error(error.message), JSON.parse(JSON.stringify(error)), {
    message: error.message,
  });

describe("Deutsche Oberfläche: Meldungen wie bisher", () => {
  let service: Service;
  let close: () => void;
  let cleanup: () => Promise<void>;

  beforeEach(async () => {
    released = new Promise<void>((resolve) => {
      release = resolve;
    });
    const t = await testDir("error-texts-german");
    cleanup = t.cleanup;
    const db = openDb(`${t.dir}/abgeholt.db`);
    close = () => db.$client.close();
    service = createService({
      db,
      dataDir: t.dir,
      recipes: new Map([["wartet", { recipe, readme: null }]]),
      cipher: await loadCipher(t.dir),
    });
  });

  afterEach(async () => {
    release();
    await service.idle();
    close();
    await cleanup();
  });

  it("zweiter Abruf desselben Kontos: „Für dieses Konto läuft schon ein Abruf“ wie bisher", async () => {
    const account = await service.createAccount({ recipeId: "wartet", name: "Konto" });
    await service.startRun(account.id);
    const error = await service.startRun(account.id).catch((caught) => caught);
    // So stand der Satz bis v0.2.7 in der deutschen Oberfläche (runs.ts, message des Servers)
    expect(error.message).toBe("Für dieses Konto läuft schon ein Abruf");
    expect(errorText(asApiError(error), "de")).toBe("Für dieses Konto läuft schon ein Abruf");
  });
});
