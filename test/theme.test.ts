import { describe, expect, it } from "vitest";
import { applyTheme, readTheme, type ThemeStorage } from "../src/ui/theme.ts";

/** Speicher im Speicher, wie localStorage */
const memoryStore = (entries: Record<string, string> = {}) => {
  const data = new Map(Object.entries(entries));
  const store: ThemeStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
  return { store, data };
};

describe("Thema hell, dunkel, System", () => {
  it("liest das gespeicherte Thema, sonst System, auch bei gesperrtem Speicher", () => {
    expect(readTheme(memoryStore({ "abgeholt-theme": "dark" }).store)).toBe("dark");
    expect(readTheme(memoryStore({ "abgeholt-theme": "lila" }).store)).toBe("system");
    expect(readTheme(undefined)).toBe("system");
    expect(
      readTheme({
        getItem: () => {
          throw new Error("gesperrt");
        },
        setItem: () => {},
        removeItem: () => {},
      }),
    ).toBe("system");
  });

  it("übernimmt das Thema unter dem alten Schlüssel einmal in den neuen", () => {
    const { store, data } = memoryStore({ "abgeholt-thema": "dunkel" });
    expect(readTheme(store)).toBe("dark");
    expect(Object.fromEntries(data)).toEqual({ "abgeholt-theme": "dark" });
    // Ein neues Thema gewinnt gegen einen übrig gebliebenen alten Schlüssel
    const both = memoryStore({ "abgeholt-thema": "hell", "abgeholt-theme": "dark" });
    expect(readTheme(both.store)).toBe("dark");
    expect(both.data.has("abgeholt-thema")).toBe(false);
  });

  it("setzt data-theme, für System nimmt es ihn weg", () => {
    const root = { dataset: {} as Record<string, string> } as unknown as HTMLElement;
    applyTheme(root, "dark");
    expect(root.dataset.theme).toBe("dark");
    applyTheme(root, "light");
    expect(root.dataset.theme).toBe("light");
    applyTheme(root, "system");
    expect(root.dataset.theme).toBeUndefined();
  });
});
