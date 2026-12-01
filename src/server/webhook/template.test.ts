import { describe, expect, it } from "vitest";
import { render, unknownPlaceholders } from "./template.ts";

const values = {
  recipe: "amazon-de",
  recipe_name: "Amazon.de",
  account: "Privat",
  invoice_id: "302-1/2",
  date: "2026-11-02",
  title: "",
  filename: "amazon-de_2026-11-02_302-1_2.pdf",
};

describe("Platzhalter", () => {
  it("ersetzt Platzhalter, auch mit Leerzeichen in den Klammern", () => {
    expect(render("{{recipe}}:{{ invoice_id }}", values)).toBe("amazon-de:302-1/2");
    expect(render("{{recipe}} {{date}} {{invoice_id}}", values)).toBe(
      "amazon-de 2026-11-02 302-1/2",
    );
  });

  it("kodiert Werte in der URL", () => {
    expect(render("https://x/{{invoice_id}}", values, encodeURIComponent)).toBe(
      "https://x/302-1%2F2",
    );
  });

  it("leerer Titel wird leer", () => {
    expect(render("[{{title}}]", values)).toBe("[]");
  });

  it("meldet unbekannte Platzhalter", () => {
    expect(unknownPlaceholders("{{recipe}} {{doc_id}} {{ foo }}")).toEqual(["doc_id", "foo"]);
  });
});
