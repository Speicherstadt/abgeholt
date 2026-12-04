import { describe, expect, it } from "vitest";
import { parseAmount, parseDate } from "../recipes/google-de/recipe.ts";

describe("Rezept google-de: Datum und Betrag aus der Liste", () => {
  const today = new Date("2026-12-01T12:00:00Z");

  it("ergänzt das laufende Jahr, außer das Datum läge in der Zukunft", () => {
    expect(parseDate("12. Nov. · Google AI Pro (2 TB) (Google One)", today)).toBe("2026-11-12");
    expect(parseDate("3. März · Google AI Pro", today)).toBe("2026-03-03");
    expect(parseDate("24. Dez. · Threema", today)).toBe("2025-12-24");
    expect(parseDate("9. Okt. 2023 · Unlimited", today)).toBe("2023-10-09");
    expect(parseDate("Weitere Transaktionen", today)).toBeNull();
  });

  it("liest Zahlungen positiv, Erstattungen negativ", () => {
    expect(parseAmount("−21,99 €")).toEqual({ total: 2199, currency: "EUR" });
    expect(parseAmount("−1.249,00 €")).toEqual({ total: 124900, currency: "EUR" });
    expect(parseAmount("4,99 €")).toEqual({ total: -499, currency: "EUR" });
    expect(parseAmount("−25,00 $")).toEqual({ total: 2500, currency: "USD" });
  });
});
