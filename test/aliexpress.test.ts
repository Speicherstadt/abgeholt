import { describe, expect, it } from "vitest";
import { betragAus, datumAus, OHNE_BELEG } from "../recipes/aliexpress/recipe.ts";

describe("Rezept aliexpress: Datum und Betrag aus der Bestellliste", () => {
  it("liest das Datum deutsch und englisch", () => {
    expect(datumAus("Abgeschlossen Datum: 9. Nov 2026 Referenznr.")).toBe("2026-11-09");
    expect(datumAus("Datum: 14. März 2025")).toBe("2025-03-14");
    expect(datumAus("Order date: Nov 9, 2026")).toBe("2026-11-09");
    expect(datumAus("ohne Datum")).toBeNull();
  });

  it("liest den Gesamtbetrag in Cent", () => {
    expect(betragAus("Kostenlose Rückgabe Gesamt:149,99€ Empfang")).toBe(14999);
    expect(betragAus("Gesamt: 1.249,00€")).toBe(124900);
    expect(betragAus("Total: €1,249.00")).toBe(124900);
    expect(betragAus("nichts")).toBeUndefined();
  });

  it("überspringt nur unbezahlte und abgebrochene Bestellungen, nicht abgeschlossene", () => {
    expect(OHNE_BELEG.test("Abgeschlossen")).toBe(false);
    expect(OHNE_BELEG.test("Lieferung ausstehend")).toBe(false);
    expect(OHNE_BELEG.test("Geschlossen")).toBe(true);
    expect(OHNE_BELEG.test("Zu zahlen")).toBe(true);
  });
});
