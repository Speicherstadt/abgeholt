import { describe, expect, it } from "vitest";
import { betragAus, datumAus } from "../recipes/google-de/recipe.ts";

describe("Rezept google-de: Datum und Betrag aus der Liste", () => {
  const heute = new Date("2026-12-01T12:00:00Z");

  it("ergänzt das laufende Jahr, außer das Datum läge in der Zukunft", () => {
    expect(datumAus("12. Nov. · Google AI Pro (2 TB) (Google One)", heute)).toBe("2026-11-12");
    expect(datumAus("3. März · Google AI Pro", heute)).toBe("2026-03-03");
    expect(datumAus("24. Dez. · Threema", heute)).toBe("2025-12-24");
    expect(datumAus("9. Okt. 2023 · Unlimited", heute)).toBe("2023-10-09");
    expect(datumAus("Weitere Transaktionen", heute)).toBeNull();
  });

  it("liest Zahlungen positiv, Erstattungen negativ", () => {
    expect(betragAus("−21,99 €")).toEqual({ total: 2199, currency: "EUR" });
    expect(betragAus("−1.249,00 €")).toEqual({ total: 124900, currency: "EUR" });
    expect(betragAus("4,99 €")).toEqual({ total: -499, currency: "EUR" });
    expect(betragAus("−25,00 $")).toEqual({ total: 2500, currency: "USD" });
  });
});
