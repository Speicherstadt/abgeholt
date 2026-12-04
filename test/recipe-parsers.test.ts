/** Was die Rezepte aus den Seiten der Portale lesen: Datum, Betrag, Status */
import { describe, expect, it } from "vitest";
import { RECEIPT } from "../recipes/de/check24/recipe.ts";
import { parseAmount as ddAmount, parseDate as ddDate } from "../recipes/de/ddownload/recipe.ts";
import { NO_RECEIPT, parseAmount as temuAmount } from "../recipes/de/temu/recipe.ts";

describe("Rezept temu-de", () => {
  it("liest den Betrag der Liste in Cent", () => {
    expect(temuAmount("23,21")).toBe(2321);
    expect(temuAmount("1.234,56")).toBe(123456);
    expect(temuAmount(undefined)).toBeUndefined();
  });
  it("überspringt nur unbezahlte und stornierte Bestellungen", () => {
    expect(NO_RECEIPT.test("Zugestellt")).toBe(false);
    expect(NO_RECEIPT.test("Storniert")).toBe(true);
  });
});

describe("Rezept ddownload-de", () => {
  it("liest Datum und Betrag einer Transaktion", () => {
    const row = "18. August 2026 10:12 #1234567890 365 Days Premium €39.99 EUR PDF";
    expect(ddDate(row)).toBe("2026-08-18");
    expect(ddDate("August 18, 2026")).toBe("2026-08-18");
    expect(ddAmount(row)).toEqual({ total: 3999, currency: "EUR" });
  });
});

describe("Rezept check24-de", () => {
  it("nimmt Versicherungsschein und Rechnungen, nicht Grüne Karte oder Bedingungen", () => {
    expect(RECEIPT.test("Versicherungsschein")).toBe(true);
    expect(RECEIPT.test("Beitragsrechnung")).toBe(true);
    expect(RECEIPT.test("MAINGAU Energie GmbH - Ihr Abschlag")).toBe(true);
    expect(RECEIPT.test("Grüne Karte")).toBe(false);
    expect(RECEIPT.test("Versicherungsbedingungen")).toBe(false);
  });
});
