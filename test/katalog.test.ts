/** Rezept-Katalog: Suche über Name, Kennung und README; Kurzbeschreibung aus dem ersten Absatz. */
import { describe, expect, it } from "vitest";
import { farbton, kurzbeschreibung, passt } from "../src/ui/katalog.ts";

const tesla = {
  id: "tesla",
  name: "Tesla",
  readme:
    "# Tesla\n\nHolt aus dem **Tesla-Konto** die Rechnungen für Premium-Konnektivität.\n\n- **Anmelden:** im Fenster",
};

describe("passt", () => {
  it("findet über Name, Kennung und README, ohne Groß- und Kleinschreibung und Akzente", () => {
    expect(passt(tesla, "TESLA")).toBe(true);
    expect(passt(tesla, "konnektivitat")).toBe(true);
    expect(passt(tesla, "tesla premium")).toBe(true);
    expect(passt(tesla, "tesla strom")).toBe(false);
    expect(passt(tesla, "  ")).toBe(true);
  });
});

describe("kurzbeschreibung", () => {
  it("nimmt den ersten Absatz ohne Überschrift und Markdown", () => {
    expect(kurzbeschreibung(tesla.readme)).toBe(
      "Holt aus dem Tesla-Konto die Rechnungen für Premium-Konnektivität.",
    );
    expect(kurzbeschreibung("Siehe [Doku](https://example.com) und `code`")).toBe(
      "Siehe Doku und code",
    );
    expect(kurzbeschreibung(null)).toBe("");
  });
});

it("farbton bleibt je Rezept gleich und liegt im Farbkreis", () => {
  expect(farbton("tesla")).toBe(farbton("tesla"));
  expect(farbton("tesla")).toBeGreaterThanOrEqual(0);
  expect(farbton("tesla")).toBeLessThan(360);
});
