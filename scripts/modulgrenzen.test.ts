import { describe, expect, it } from "vitest";
import { importe, pruefeDatei } from "./modulgrenzen.ts";

const regeln = (datei: string, text: string) => pruefeDatei(datei, text).map((f) => f.regel);

describe("importe", () => {
  it("findet statische, Typ-, Re-Export- und dynamische Imports mit Zeile", () => {
    const text = `import { a } from "./a.ts";\nimport type { B } from "../b.ts";\nexport { c } from "c";\nconst d = await import("./d.ts");\n`;
    expect(importe(text)).toEqual([
      { ziel: "./a.ts", zeile: 1, nurTyp: false },
      { ziel: "../b.ts", zeile: 2, nurTyp: true },
      { ziel: "c", zeile: 3, nurTyp: false },
      { ziel: "./d.ts", zeile: 4, nurTyp: false },
    ]);
  });
});

describe("Modulgrenzen", () => {
  it("Rezepte: nur der Vertrag und Typen aus playwright", () => {
    expect(
      regeln(
        "recipes/x/recipe.ts",
        `import { defineApiRecipe } from "../../src/recipe/contract.ts";`,
      ),
    ).toEqual([]);
    expect(regeln("recipes/x/recipe.ts", `import type { Page } from "playwright";`)).toEqual([]);
    expect(
      regeln("recipes/x/recipe.ts", `import { openDb } from "../../src/server/db/index.ts";`),
    ).toEqual(["Rezepte importieren aus dem Projekt nur src/recipe/contract.ts"]);
    expect(regeln("recipes/x/recipe.ts", `import { chromium } from "playwright";`)).toEqual([
      "Rezepte importieren von außen nur Typen aus playwright",
    ]);
    expect(regeln("recipes/x/recipe.ts", `import { readFile } from "node:fs/promises";`)).toEqual([
      "Rezepte importieren von außen nur Typen aus playwright",
    ]);
  });

  it("src/recipe kennt den Server nicht, der Server die Oberfläche nicht", () => {
    expect(
      regeln("src/recipe/execute.ts", `import { x } from "../server/service.ts";`),
    ).toHaveLength(1);
    expect(regeln("src/server/api.ts", `import { x } from "../ui/api.ts";`)).toHaveLength(1);
    expect(
      regeln("src/server/service.ts", `import { executeRecipe } from "../recipe/execute.ts";`),
    ).toEqual([]);
  });

  it("die Oberfläche holt vom Server nur Typen", () => {
    expect(regeln("src/ui/api.ts", `import type { Service } from "../server/service.ts";`)).toEqual(
      [],
    );
    expect(
      regeln("src/ui/api.ts", `import { createService } from "../server/service.ts";`),
    ).toEqual(["Die Oberfläche holt vom Server nur Typen (import type)"]);
  });
});
