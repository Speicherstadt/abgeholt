import { describe, expect, it } from "vitest";
import { NO_RECEIPT, parseAmount, parseDate } from "../recipes/de/aliexpress/recipe.ts";

describe("Rezept aliexpress-de: Datum und Betrag aus der Bestellliste", () => {
  it("liest das Datum deutsch und englisch", () => {
    expect(parseDate("Abgeschlossen Datum: 9. Nov 2026 Referenznr.")).toBe("2026-11-09");
    expect(parseDate("Datum: 14. März 2025")).toBe("2025-03-14");
    expect(parseDate("Order date: Nov 9, 2026")).toBe("2026-11-09");
    expect(parseDate("ohne Datum")).toBeNull();
  });

  it("liest den Gesamtbetrag in Cent", () => {
    expect(parseAmount("Kostenlose Rückgabe Gesamt:149,99€ Empfang")).toBe(14999);
    expect(parseAmount("Gesamt: 1.249,00€")).toBe(124900);
    expect(parseAmount("Total: €1,249.00")).toBe(124900);
    expect(parseAmount("nichts")).toBeUndefined();
  });

  it("überspringt nur unbezahlte und abgebrochene Bestellungen, nicht abgeschlossene", () => {
    expect(NO_RECEIPT.test("Abgeschlossen")).toBe(false);
    expect(NO_RECEIPT.test("Lieferung ausstehend")).toBe(false);
    expect(NO_RECEIPT.test("Geschlossen")).toBe(true);
    expect(NO_RECEIPT.test("Zu zahlen")).toBe(true);
  });
});
