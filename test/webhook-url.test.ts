/**
 * Strenge Prüfung von Webhook-Zielen beim Anlegen und Ändern (#104, #105): nur Platzhalter aus der Liste, kein
 * Platzhalter im Host, keine Zugangsdaten (@) in der Adresse. Schon gespeicherte Ziele bleiben unberührt.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.ts";
import { testDir } from "./helpers.ts";

let app: Awaited<ReturnType<typeof createApp>>;
let cleanup: () => Promise<void>;

beforeAll(async () => {
  const t = await testDir("webhook-url");
  cleanup = t.cleanup;
  app = await createApp({ dataDir: t.dir, recipesDir: "recipes", deliveryIntervalMs: 0 });
});

afterAll(async () => {
  await app.close();
  await cleanup();
});

async function call(method: string, path: string, body?: unknown) {
  const response = await app.app.request(`http://localhost/api/v1${path}`, {
    method,
    headers: { host: "localhost", ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  return { status: response.status, json: text ? JSON.parse(text) : null };
}

const errorCode = async (method: string, path: string, body: unknown) => {
  const result = await call(method, path, body);
  return { status: result.status, code: result.json?.error?.messageCode };
};

describe("Platzhalter aus Object.prototype (#104)", () => {
  it("weist {{constructor}} und {{__proto__}} in jedem Feld eines Webhooks ab, statt sie als bekannt zu speichern", async () => {
    for (const body of [
      { url: "https://example.org/{{constructor}}" },
      { url: "https://example.org/x", headers: { Authorization: "{{constructor}}" } },
      { url: "https://example.org/x", params: { id: "{{__proto__}}" } },
    ]) {
      expect(await errorCode("POST", "/webhooks", { name: "W", ...body })).toEqual({
        status: 400,
        code: "webhook_unknown_placeholders",
      });
    }
    const created = await call("POST", "/webhooks", { name: "W", url: "https://example.org/x" });
    expect(
      await errorCode("PATCH", `/webhooks/${created.json.id}`, {
        headers: { Authorization: "{{constructor}}" },
      }),
    ).toEqual({ status: 400, code: "webhook_unknown_placeholders" });
  });

  it("weist {{constructor}} in Betreff und Text eines E-Mail-Ziels ab", async () => {
    for (const fields of [
      { subject: "Rechnung {{constructor}}" },
      { subject: "Rechnung", text: "{{__proto__}}" },
    ]) {
      expect(
        await errorCode("POST", "/webhooks", {
          kind: "email",
          name: "M",
          to: "belege@example.org",
          ...fields,
        }),
      ).toEqual({ status: 400, code: "webhook_unknown_placeholders" });
    }
  });
});
