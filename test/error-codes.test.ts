/**
 * Fehlermeldungen des Servers mit Code (Issue #80, Schritt a): Jeder Code hat Texte in beiden Sprachen, ein
 * ServiceError braucht einen Code, und die Oberfläche übersetzt den Code oder zeigt sonst die bisherige Meldung.
 */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import de from "../messages/de.json";
import en from "../messages/en.json";
import { serviceErrorCodes } from "../src/server/service/error-codes.ts";
import { ServiceError } from "../src/server/service.ts";
import { errorText } from "../src/ui/errors.ts";

const texts: { de: Record<string, unknown>; en: Record<string, unknown> } = { de, en };

/** Alle Wortlaute eines Texts: ein String oder die Varianten (`match`) der Form von inlang */
const variants = (message: unknown): string[] =>
  typeof message === "string"
    ? [message]
    : Array.isArray(message)
      ? message.flatMap((m: { match?: Record<string, string> }) => Object.values(m.match ?? {}))
      : [];

/** Die Werte, die ein Text einsetzt: `{id}` → id; bei Varianten auch die Werte, nach denen sie wählen */
const placeholders = (message: unknown) => {
  const inputs = Array.isArray(message)
    ? message.flatMap((m: { declarations?: string[] }) =>
        (m.declarations ?? []).flatMap((d) => d.match(/^input (\w+)$/)?.[1] ?? []),
      )
    : [];
  const used = variants(message).flatMap((text) =>
    [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]),
  );
  return [...new Set([...inputs, ...used])].sort();
};

describe("Codes der Fehlermeldungen des Servers", () => {
  it("jeder Code hat einen Text auf Deutsch und auf Englisch", () => {
    const missing = serviceErrorCodes.flatMap((code) =>
      Object.entries(texts)
        .filter(([, messages]) => {
          const found = variants(messages[`error_${code}`]);
          return found.length === 0 || found.some((text) => !text.trim());
        })
        .map(([locale]) => `${locale}: error_${code}`),
    );
    expect(missing).toEqual([]);
  });

  it("beide Sprachen setzen dieselben Werte ein", () => {
    const differing = serviceErrorCodes.filter(
      (code) =>
        placeholders(texts.de[`error_${code}`]).join() !==
        placeholders(texts.en[`error_${code}`]).join(),
    );
    expect(differing).toEqual([]);
  });

  it("jeder Code der Liste wird im Server auch benutzt", async () => {
    const dir = join(import.meta.dirname, "../src/server/service");
    const files = (await readdir(dir)).filter((f) => f.endsWith(".ts") && f !== "error-codes.ts");
    const source = (await Promise.all(files.map((f) => readFile(join(dir, f), "utf8")))).join("\n");
    expect(serviceErrorCodes.filter((code) => !source.includes(`"${code}"`))).toEqual([]);
  });

  it("ein ServiceError ohne bekannten Code lässt sich nicht bauen", () => {
    // Die Typprüfung (bun run typecheck) schlägt fehl, wenn diese Zeilen keinen Fehler mehr hätten
    // @ts-expect-error: Code fehlt
    expect(new ServiceError(400, "Nur eine Meldung").status).toBe(400);
    // @ts-expect-error: unbekannter Code
    expect(new ServiceError(400, "gibts_nicht", "Meldung").status).toBe(400);
    const error = new ServiceError(404, "recipe_unknown", "Unbekanntes Rezept „x“", {
      params: { id: "x" },
    });
    expect(error).toMatchObject({
      status: 404,
      messageCode: "recipe_unknown",
      message: "Unbekanntes Rezept „x“",
      params: { id: "x" },
    });
  });
});

/** Fehler, wie ihn die Oberfläche aus einer Antwort der API baut */
const apiError = (body: {
  message: string;
  messageCode?: string;
  params?: object;
  detail?: string;
}) => Object.assign(new Error(body.message), body);

describe("Fehlermeldung in der Oberfläche", () => {
  it("übersetzt den Code und setzt die Werte ein", () => {
    const error = apiError({
      message: "URL muss mit http:// oder https:// beginnen",
      messageCode: "webhook_url_protocol",
      params: {},
    });
    expect(errorText(error, "en")).toBe("The URL must start with http:// or https://");
    expect(errorText(error, "de")).toBe("URL muss mit http:// oder https:// beginnen");
    const withParams = apiError({
      message: "Unbekanntes Rezept „x“",
      messageCode: "recipe_unknown",
      params: { id: "x" },
    });
    expect(errorText(withParams, "en")).toBe("Unknown recipe “x”");
    expect(errorText(withParams, "de")).toBe("Unbekanntes Rezept „x“");
  });

  it("die Anmeldung am Postfach abgelehnt: auf Englisch und Deutsch", () => {
    const error = apiError({
      message: "Anmeldung am Postfach abgelehnt",
      messageCode: "mailbox_auth_refused",
      params: {},
    });
    expect(errorText(error, "en")).toBe("The mailbox refused the sign-in");
    expect(errorText(error, "de")).toBe("Anmeldung am Postfach abgelehnt");
  });

  it("die rohe Antwort steht unverändert hinter dem übersetzten Satz", () => {
    const error = apiError({
      message: "getaddrinfo ENOTFOUND imap.gibtsnicht.example",
      messageCode: "mailbox_test_failed",
      params: {},
      detail: "getaddrinfo ENOTFOUND imap.gibtsnicht.example",
    });
    expect(errorText(error, "en")).toBe(
      "The mailbox test failed: getaddrinfo ENOTFOUND imap.gibtsnicht.example",
    );
    expect(errorText(error, "de")).toBe(
      "Test des Postfachs fehlgeschlagen: getaddrinfo ENOTFOUND imap.gibtsnicht.example",
    );
  });

  it("E-Mail-Ziel und Webhook: Feld gilt nicht, mit Zielart und Feldern als Werte", () => {
    const email = apiError({
      message: "Gilt nicht für ein E-Mail-Ziel: url, headers",
      messageCode: "target_field_not_applicable",
      params: { kind: "email", fields: "url, headers" },
    });
    expect(errorText(email, "de")).toBe("Gilt nicht für ein E-Mail-Ziel: url, headers");
    expect(errorText(email, "en")).toBe("Does not apply to an e-mail destination: url, headers");
    const webhook = apiError({
      message: "Gilt nicht für ein Webhook: to",
      messageCode: "target_field_not_applicable",
      params: { kind: "webhook", fields: "to" },
    });
    expect(errorText(webhook, "de")).toBe("Gilt nicht für ein Webhook: to");
    expect(errorText(webhook, "en")).toBe("Does not apply to a webhook: to");
  });

  it("Testmail: die Antwort des Versands steht unverändert dahinter", () => {
    const error = apiError({
      message: "Connection timeout",
      messageCode: "smtp_test_failed",
      params: {},
      detail: "Connection timeout",
    });
    expect(errorText(error, "en")).toBe("The test e-mail was not sent: Connection timeout");
    expect(errorText(error, "de")).toBe("Testmail nicht gesendet: Connection timeout");
  });

  it("ohne Code oder mit unbekanntem Code bleibt die bisherige Meldung", () => {
    expect(errorText(apiError({ message: "url: Invalid input" }), "en")).toBe("url: Invalid input");
    expect(errorText(apiError({ message: "Alte Meldung", messageCode: "gibts_nicht" }), "en")).toBe(
      "Alte Meldung",
    );
    expect(errorText(apiError({ message: "Alte Meldung", messageCode: "toString" }), "en")).toBe(
      "Alte Meldung",
    );
    expect(errorText("nur Text", "en")).toBe("nur Text");
  });
});
