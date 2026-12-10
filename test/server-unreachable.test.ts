/**
 * Server nicht erreichbar (#131): Scheitert `fetch` mit einem Netzwerkfehler, zeigt die Oberfläche einen Satz in
 * ihrer Sprache statt der rohen Browsermeldung („Failed to fetch“, „NetworkError when attempting to fetch resource.“,
 * „Load failed“). Alle Browser werfen dabei einen `TypeError`; erkannt wird er daran, nicht am Text.
 */
import { describe, expect, it } from "vitest";
import { errorText } from "../src/ui/errors.ts";

describe("errorText bei nicht erreichbarem Server", () => {
  it.each([
    "Failed to fetch", // Chromium
    "NetworkError when attempting to fetch resource.", // Firefox
    "Load failed", // Safari
  ])("zeigt auf Deutsch den Satz statt der rohen Browsermeldung „%s“", (raw) => {
    expect(errorText(new TypeError(raw), "de")).toBe(
      "Abgeholt ist nicht erreichbar. Läuft das Programm noch?",
    );
  });

  it("zeigt auf Englisch den englischen Satz", () => {
    expect(errorText(new TypeError("Failed to fetch"), "en")).toBe(
      "Abgeholt can't be reached. Is it still running?",
    );
  });

  it("lässt andere Fehler unverändert", () => {
    expect(errorText(new Error("Failed to fetch"), "de")).toBe("Failed to fetch");
    expect(errorText(new Error("HTTP 500"), "en")).toBe("HTTP 500");
    expect(errorText("roh", "de")).toBe("roh");
  });
});
