/** Was die Rezepte aus den Seiten der Portale lesen: Datum, Betrag, Status */
import { describe, expect, it } from "vitest";
import { BELEG } from "../recipes/check24-de/recipe.ts";
import { betragAus as ddBetrag, datumAus as ddDatum } from "../recipes/ddownload/recipe.ts";
import { OHNE_QUITTUNG, betragAus as temuBetrag } from "../recipes/temu/recipe.ts";

describe("Rezept temu", () => {
  it("liest den Betrag der Liste in Cent", () => {
    expect(temuBetrag("23,21")).toBe(2321);
    expect(temuBetrag("1.234,56")).toBe(123456);
    expect(temuBetrag(undefined)).toBeUndefined();
  });
  it("überspringt nur unbezahlte und stornierte Bestellungen", () => {
    expect(OHNE_QUITTUNG.test("Zugestellt")).toBe(false);
    expect(OHNE_QUITTUNG.test("Storniert")).toBe(true);
  });
});

describe("Rezept ddownload", () => {
  it("liest Datum und Betrag einer Transaktion", () => {
    const zeile = "18. August 2026 10:12 #1234567890 365 Days Premium €39.99 EUR PDF";
    expect(ddDatum(zeile)).toBe("2026-08-18");
    expect(ddDatum("August 18, 2026")).toBe("2026-08-18");
    expect(ddBetrag(zeile)).toEqual({ total: 3999, currency: "EUR" });
  });
});

describe("Rezept check24-de", () => {
  it("nimmt Versicherungsschein und Rechnungen, nicht Grüne Karte oder Bedingungen", () => {
    expect(BELEG.test("Versicherungsschein")).toBe(true);
    expect(BELEG.test("Beitragsrechnung")).toBe(true);
    expect(BELEG.test("MAINGAU Energie GmbH - Ihr Abschlag")).toBe(true);
    expect(BELEG.test("Grüne Karte")).toBe(false);
    expect(BELEG.test("Versicherungsbedingungen")).toBe(false);
  });
});
