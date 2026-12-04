/**
 * Browser-Mechanik mit echtem Chromium, ohne Portal: Sitzung des Kontos speichern und beim nächsten
 * Abruf wiederherstellen, automatischer Login mit Zugangsdaten und TOTP. Die „Anmeldung“ ist hier
 * ein Cookie, das das Rezept selbst setzt.
 */
import { describe, expect, it } from "vitest";
import type { Session } from "../src/recipe/browser.ts";
import { defineBrowserRecipe } from "../src/recipe/contract.ts";
import { executeRecipe } from "../src/recipe/execute.ts";

const SITE = "https://abgeholt.invalid";
const pdf = new TextEncoder().encode("%PDF-1.4\n%%EOF\n");
const totps: string[] = [];

const recipe = defineBrowserRecipe({
  id: "mechanik",
  name: "Mechanik",
  version: "1.0.0",
  loginUrl: `${SITE}/login`,
  async isLoggedIn({ context }) {
    return (await context.cookies(SITE)).some((c) => c.name === "sitzung");
  },
  async login({ context, hasTotp, totp }, credentials) {
    if (credentials.password !== "richtig") throw new Error("Falsches Passwort");
    if (hasTotp) totps.push(totp());
    await context.addCookies([
      {
        name: "sitzung",
        value: credentials.username,
        url: SITE,
        expires: Date.now() / 1000 + 3600,
      },
    ]);
  },
  async listInvoices({ page, step }) {
    await step("Seite rendern", () => page.setContent("<h1>Rechnungen</h1>"));
    const heading = await page.getByRole("heading").textContent();
    return heading === "Rechnungen" ? [{ id: "1", date: "2026-11-01" }] : [];
  },
  async download() {
    return { bytes: pdf };
  },
});

async function runRecipe(options: {
  session?: Session | null;
  credentials?: { username: string; password: string; totpSecret?: string };
}) {
  let saved: Session | null = null;
  const result = await executeRecipe({
    recipe,
    secrets: {},
    since: "2026-01-01",
    isKnown: () => false,
    onInvoice: async () => {},
    onSession: (s) => {
      saved = s;
    },
    ...options,
  });
  return { result, saved: saved as Session | null };
}

describe("Browser-Rezepte", () => {
  it("ohne Sitzung und ohne Zugangsdaten: Anmeldung nötig", async () => {
    const { result, saved } = await runRecipe({});
    expect(result.status).toBe("login_required");
    expect(saved).toBeNull();
  });

  it("meldet sich mit Zugangsdaten an, speichert die Sitzung und nutzt sie beim nächsten Mal", async () => {
    const first = await runRecipe({
      credentials: {
        username: "kunde",
        password: "richtig",
        totpSecret: "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",
      },
    });
    expect(first.result).toMatchObject({ status: "ok", downloaded: 1 });
    expect(totps).toHaveLength(1);
    expect(totps[0]).toMatch(/^\d{6}$/);
    expect(first.saved?.cookies.map((c) => c.name)).toEqual(["sitzung"]);

    const second = await runRecipe({ session: first.saved });
    expect(second.result).toMatchObject({ status: "ok", downloaded: 1 });
    expect(totps).toHaveLength(1);
  });

  it("falsches Passwort: Anmeldung nötig, mit dem Grund", async () => {
    const { result } = await runRecipe({ credentials: { username: "kunde", password: "falsch" } });
    expect(result).toMatchObject({
      status: "login_required",
      errors: [{ step: "Anmelden", message: "Falsches Passwort" }],
    });
  });
});
