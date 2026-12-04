import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  browserRegion,
  countryOfRecipe,
  REGION_COUNTRIES,
  recipeIdFromPath,
  recipePathFromId,
  toOwnRecipeSource,
  toRepoRecipeSource,
} from "./recipe-path.ts";

describe("Kennung und Ordner eines Rezepts", () => {
  it("bildet die Kennung aus Land und Name, globale ohne Land", () => {
    expect(recipeIdFromPath("de/amazon")).toBe("amazon-de");
    expect(recipeIdFromPath("recipes/de/check24")).toBe("check24-de");
    expect(recipeIdFromPath("global/github")).toBe("github");
    expect(recipeIdFromPath("recipes/global/claude/")).toBe("claude");
    expect(recipeIdFromPath("uk/amazon")).toBe("amazon-uk");
    expect(recipeIdFromPath("de/stadtwerke-ulm")).toBe("stadtwerke-ulm-de");
  });

  it("rechnet den Ordner aus der Kennung zurück", () => {
    expect(recipePathFromId("amazon-de")).toBe("de/amazon");
    expect(recipePathFromId("amazon-uk")).toBe("uk/amazon");
    expect(recipePathFromId("stadtwerke-ulm-de")).toBe("de/stadtwerke-ulm");
    expect(recipePathFromId("github")).toBe("global/github");
    expect(recipePathFromId("check24")).toBe("global/check24");
  });

  it("ist für jedes Rezept im Repo in beide Richtungen eindeutig", () => {
    const root = join(import.meta.dirname, "../../recipes");
    const folders = readdirSync(root, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .flatMap((d) => readdirSync(join(root, d.name)).map((name) => `${d.name}/${name}`));
    expect(folders.length).toBeGreaterThanOrEqual(14);
    for (const folder of folders) expect(recipePathFromId(recipeIdFromPath(folder))).toBe(folder);
  });

  it("lehnt Ordner ab, aus denen keine eindeutige Kennung entsteht", () => {
    expect(() => recipeIdFromPath("amazon-de")).toThrow("kein Rezeptordner");
    expect(() => recipeIdFromPath("de/amazon/recipe.ts")).toThrow("kein Rezeptordner");
    expect(() => recipeIdFromPath("deu/amazon")).toThrow("weder global noch ein Länderkürzel");
    expect(() => recipeIdFromPath("global/amazon-de")).toThrow("endet nicht auf ein Länderkürzel");
    expect(() => recipeIdFromPath("de/Amazon")).toThrow("kein Rezeptordner");
    expect(() => recipePathFromId("../x")).toThrow("keine Kennung");
  });
});

describe("Land, Sprache und Zeitzone eines Rezepts", () => {
  it("liest das Land aus der Kennung, ein globales hat keins", () => {
    expect(countryOfRecipe("amazon-de")).toBe("de");
    expect(countryOfRecipe("stadtwerke-ulm-de")).toBe("de");
    expect(countryOfRecipe("amazon-uk")).toBe("uk");
    expect(countryOfRecipe("github")).toBeNull();
    expect(countryOfRecipe("check24")).toBeNull();
  });

  it("gibt dem Browser Sprache und Zeitzone des Landes", () => {
    expect(browserRegion("amazon-de")).toEqual({ locale: "de-DE", timezoneId: "Europe/Berlin" });
    expect(browserRegion("x-at")).toEqual({ locale: "de-AT", timezoneId: "Europe/Vienna" });
    expect(browserRegion("x-ch")).toEqual({ locale: "de-CH", timezoneId: "Europe/Zurich" });
    expect(browserRegion("amazon-uk")).toEqual({ locale: "en-GB", timezoneId: "Europe/London" });
    expect(browserRegion("x-us")).toEqual({ locale: "en-US", timezoneId: "America/New_York" });
    expect(browserRegion("x-fr")).toEqual({ locale: "fr-FR", timezoneId: "Europe/Paris" });
  });

  it("ein globales Rezept spricht Englisch ohne feste Zeitzone", () => {
    expect(browserRegion("github")).toEqual({ locale: "en-US" });
  });

  it("ein unbekanntes Land legt nichts fest", () => {
    expect(browserRegion("x-zz")).toEqual({});
  });

  it("kennt jedes Land, für das es im Repo Rezepte gibt", () => {
    const root = join(import.meta.dirname, "../../recipes");
    const countries = readdirSync(root, { withFileTypes: true })
      .filter((d) => d.isDirectory() && d.name !== "global")
      .map((d) => d.name);
    expect(countries).toContain("de");
    for (const country of countries) expect(REGION_COUNTRIES).toContain(country);
  });
});

describe("Import des Vertrags zwischen Repo und Datenordner", () => {
  const repo = `import type { InvoiceRef } from "../../../src/recipe/contract.ts";
import { defineBrowserRecipe } from '../../../src/recipe/contract.ts';
const text = "../../../src/recipe/contract.ts ist der Vertrag";`;
  const own = `import type { InvoiceRef } from "../../src/recipe/contract.ts";
import { defineBrowserRecipe } from '../../src/recipe/contract.ts';
const text = "../../../src/recipe/contract.ts ist der Vertrag";`;

  it("schreibt nur den Importpfad um, hin und zurück", () => {
    expect(toOwnRecipeSource(repo)).toBe(own);
    expect(toRepoRecipeSource(own)).toBe(repo);
  });

  it("lässt einen Quelltext, der schon passt, wie er ist", () => {
    expect(toOwnRecipeSource(own)).toBe(own);
    expect(toRepoRecipeSource(repo)).toBe(repo);
  });
});
