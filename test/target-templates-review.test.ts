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
    if (parsed.kind !== "webhook") throw new Error("keine Webhook-Vorlage");
    expect(templateUrl(parsed, {})).toBe("{{constructor}}/upload");
    expect(invalidFields(parsed, {}).map((f) => f.name)).toEqual(["constructor"]);
    expect(targetFromTemplate(parsed, {}).url).toBe("/upload");
  });
});

describe("Prüfung einer Vorlage: Sicherheit der Webhook-URL", () => {
  const withToken = (url: string, extraFields: unknown[] = []) =>
    JSON.stringify({
      name: "Beispiel",
      kind: "webhook",
      description: { de: "Legt jede Rechnung an.", en: "Files every invoice." },
      fields: [
        ...extraFields,
        { name: "token", type: "secret", label: { de: "Token", en: "Token" } },
      ],
      webhook: {
        url,
        headers: { Authorization: "Bearer {{token}}" },
        fileField: "file",
      },
    });

  it("weist einen Rechnungs-Platzhalter im Host der Vorlagen-URL ab", () => {
    expect(() =>
      parseTargetTemplate("portal-host", withToken("https://{{invoice_id}}/upload"), null),
    ).toThrow(/Host/);
    expect(() =>
      parseTargetTemplate(
        "portal-subdomain",
        withToken("https://{{title}}.service.example/upload"),
        null,
      ),
    ).toThrow(/Host/);
  });

  it("erlaubt einen Rechnungs-Platzhalter im Pfad oder Query der Vorlagen-URL", () => {
    expect(() =>
      parseTargetTemplate(
        "portal-path",
        withToken("https://api.example.org/upload/{{invoice_id}}?ref={{title}}"),
        null,
      ),
    ).not.toThrow();
  });

  it("erlaubt ein Textfeld (kein Rechnungs-Platzhalter) im Host der Vorlagen-URL", () => {
    const tenantField = { name: "tenant", type: "text", label: { de: "Mandant", en: "Tenant" } };
    expect(() =>
      parseTargetTemplate(
        "tenant-host",
        withToken("https://{{tenant}}.service.example/upload", [tenantField]),
        null,
      ),
    ).not.toThrow();
  });

  it("weist Userinfo (@) in der Vorlagen-URL ab, damit keine Zieladresse vorgetäuscht wird", () => {
    const addressField = { name: "address", type: "url", label: { de: "Adresse", en: "Address" } };
    expect(() =>
      parseTargetTemplate(
        "userinfo-field",
        withToken("{{address}}@attacker.example/upload", [addressField]),
        null,
      ),
    ).toThrow(/@/);
    expect(() =>
      parseTargetTemplate(
        "userinfo-fixed",
        withToken("https://api.lexware.io@attacker.example/v1/files"),
        null,
      ),
    ).toThrow(/@/);
    for (const url of [
      "https://@attacker.example/v1/files",
      " https://@attacker.example/v1/files",
      " https://:@attacker.example/v1/files",
      "ht\ttps://@attacker.example/v1/files",
    ]) {
      expect(() => parseTargetTemplate("userinfo-empty", withToken(url), null)).toThrow(/@/);
    }
  });
});

describe("Webhook-Vorlage mit einem Feld vom Typ E-Mail", () => {
  const parse = (url: string) =>
    parseTargetTemplate(
      "beispiel",
      JSON.stringify({
        name: "Beispiel",
        kind: "webhook",
        description: { de: "Lädt hoch.", en: "Uploads." },
        fields: [{ name: "mail", type: "email", label: { de: "Postfach", en: "Mailbox" } }],
        webhook: { url, fileField: "file" },
      }),
      null,
    );

  it("im Pfad lädt sie, sonst ließe sich eine Adresse nie in den Pfad setzen", () => {
    expect(() => parse("https://h.example/{{mail}}")).not.toThrow();
  });

  it("vor dem Host wird sie abgewiesen, sonst lüde sie, und jedes Ziel daraus scheiterte am @", () => {
    expect(() => parse("https://{{mail}}/upload")).toThrow(/@/);
  });
});
