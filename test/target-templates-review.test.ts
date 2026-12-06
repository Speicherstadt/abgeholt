/**
 * Prüfung #66: Ein Platzhalter im Webhook, der nur wie eine Eigenschaft jedes Objekts heißt ({{constructor}}), ist
 * weder ein Feld noch ein Platzhalter der Rechnung und muss beim Laden abgewiesen werden.
 */
import { describe, expect, it } from "vitest";
import { parseTargetTemplate } from "../src/server/targets.ts";
import { invalidFields, targetFromTemplate, templateUrl } from "../src/ui/target-template.ts";

const template = (url: string, fieldName = "address") => ({
  name: "Beispiel",
  kind: "webhook",
  description: { de: "Legt jede Rechnung an.", en: "Files every invoice." },
  fields: [{ name: fieldName, type: "url", label: { de: "Adresse", en: "Address" } }],
  webhook: { url, fileField: "file" },
});

describe("Prüfung einer Vorlage: Namen aus Object.prototype", () => {
  it("weist {{constructor}} als unbekannten Platzhalter ab", () => {
    const json = JSON.stringify(template("{{address}}/{{constructor}}"));
    expect(() => parseTargetTemplate("beispiel", json, null)).toThrow(/Unbekannter Platzhalter/);
  });

  it("nimmt ein Feld namens „constructor“ nicht als Platzhalter der Rechnung", () => {
    const json = JSON.stringify(template("{{constructor}}/upload", "constructor"));
    expect(() => parseTargetTemplate("beispiel", json, null)).not.toThrow();
  });

  it("stürzt bei Feldnamen „constructor“ und leerer Eingabe in target-template.ts nicht ab", () => {
    const parsed = parseTargetTemplate(
      "beispiel",
      JSON.stringify(template("{{constructor}}/upload", "constructor")),
      null,
    );
    expect(templateUrl(parsed, {})).toBe("{{constructor}}/upload");
    expect(invalidFields(parsed, {}).map((f) => f.name)).toEqual(["constructor"]);
    expect(targetFromTemplate(parsed, {}).url).toBe("/upload");
  });
});
