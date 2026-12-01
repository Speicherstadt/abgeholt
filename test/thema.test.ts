import { describe, expect, it } from "vitest";
import { liesThema, wendeThemaAn } from "../src/ui/thema.ts";

describe("Thema hell, dunkel, System", () => {
  it("liest das gespeicherte Thema, sonst System, auch bei gesperrtem Speicher", () => {
    const speicher = (wert: string | null) => ({ getItem: () => wert, setItem: () => {} });
    expect(liesThema(speicher("dunkel"))).toBe("dunkel");
    expect(liesThema(speicher("lila"))).toBe("system");
    expect(liesThema(undefined)).toBe("system");
    expect(
      liesThema({
        getItem: () => {
          throw new Error("gesperrt");
        },
        setItem: () => {},
      }),
    ).toBe("system");
  });

  it("setzt data-theme, für System nimmt es ihn weg", () => {
    const root = { dataset: {} as Record<string, string> } as unknown as HTMLElement;
    wendeThemaAn(root, "dunkel");
    expect(root.dataset.theme).toBe("dark");
    wendeThemaAn(root, "hell");
    expect(root.dataset.theme).toBe("light");
    wendeThemaAn(root, "system");
    expect(root.dataset.theme).toBeUndefined();
  });
});
