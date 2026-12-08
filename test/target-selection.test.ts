/** Klick-Regeln der Haken „Konten je Ziel“ (#64) in der Oberfläche (src/ui/target-selection.ts) */
import { describe, expect, it } from "vitest";
import { afterAccountClick, afterAllClick, triState } from "../src/ui/target-selection.ts";

const all = ["a", "b", "c"];

describe("Haken oben und je Konto", () => {
  it("der Haken oben zeigt voll, Strich oder leer, damit „einige“ nicht wie „alle“ aussieht", () => {
    expect(triState("all")).toBe("all");
    expect(triState(["a"])).toBe("some");
    expect(triState([])).toBe("none");
  });

  it("Klick oben: voll wird leer, Strich und leer werden voll, damit ein Klick alle an- und ausschaltet", () => {
    expect(afterAllClick("all")).toEqual([]);
    expect(afterAllClick(["a"])).toBe("all");
    expect(afterAllClick([])).toBe("all");
  });

  it("ein Konto aus „voll“ abwählen ergibt den Strich mit den übrigen, damit nicht alle wegfallen", () => {
    expect(afterAccountClick("all", "b", all)).toEqual(["a", "c"]);
  });

  it("alle Konten einzeln angehakt ergibt wieder voll, damit künftige Konten wieder dazukommen", () => {
    expect(afterAccountClick(["a", "c"], "b", all)).toBe("all");
    expect(afterAccountClick(["a"], "b", all)).toEqual(["a", "b"]);
  });

  it("das letzte Konto abwählen ergibt leer, damit „kein Konto“ sichtbar bleibt", () => {
    expect(afterAccountClick(["a"], "a", all)).toEqual([]);
  });
});
