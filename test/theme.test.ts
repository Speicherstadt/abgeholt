import { describe, expect, it } from "vitest";
import { applyTheme, readTheme } from "../src/ui/theme.ts";

describe("Thema hell, dunkel, System", () => {
  it("liest das gespeicherte Thema, sonst System, auch bei gesperrtem Speicher", () => {
    const store = (value: string | null) => ({ getItem: () => value, setItem: () => {} });
    expect(readTheme(store("dunkel"))).toBe("dunkel");
    expect(readTheme(store("lila"))).toBe("system");
    expect(readTheme(undefined)).toBe("system");
    expect(
      readTheme({
        getItem: () => {
          throw new Error("gesperrt");
        },
        setItem: () => {},
      }),
    ).toBe("system");
  });

  it("setzt data-theme, für System nimmt es ihn weg", () => {
    const root = { dataset: {} as Record<string, string> } as unknown as HTMLElement;
    applyTheme(root, "dunkel");
    expect(root.dataset.theme).toBe("dark");
    applyTheme(root, "hell");
    expect(root.dataset.theme).toBe("light");
    applyTheme(root, "system");
    expect(root.dataset.theme).toBeUndefined();
  });
});
