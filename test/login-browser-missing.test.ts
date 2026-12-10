/**
 * Fehlt der Browser, zeigt das Anmeldefenster einen eigenen Code mit Text in beiden Sprachen (Issue #131). Ohne ihn
 * stand hinter „Sign-in failed“ der deutsche Grund aus browser.ts, auch auf Englisch.
 */
import { describe, expect, it } from "vitest";
import { defineBrowserRecipe } from "../src/recipe/contract.ts";
import { interactiveLogin } from "../src/recipe/login-window.ts";
import { storedErrorText } from "../src/ui/errors.ts";

const portal = defineBrowserRecipe({
  id: "portal",
  name: "Portal",
  version: "1.0.0",
  loginUrl: "https://portal.example/login",
  async isLoggedIn() {
    return false;
  },
  async listInvoices() {
    return [];
  },
  async download() {
    throw new Error("nicht gebraucht");
  },
});

describe("Anmeldefenster ohne Browser", () => {
  it("zeigt auf Englisch einen deutschen Grund hinter „Sign-in failed“, wenn der Browser fehlt und kein eigener Code ihn ersetzt", async () => {
    const result = await interactiveLogin({
      recipe: portal,
      session: null,
      browser: { executablePath: "/nicht/vorhanden/browser" },
    });
    if (result.status === "ok") throw new Error("Anmeldung darf ohne Browser nicht gelingen");
    expect(result.messageCode).toBe("login_browser_missing");
    const stored = {
      message: result.message,
      messageCode: result.messageCode,
      detail: result.detail,
    };
    const english = storedErrorText(stored, "en");
    const german = storedErrorText(stored, "de");
    expect(english).toMatch(/^No browser found/);
    expect(english).not.toMatch(/Kein Browser|Sign-in failed/);
    expect(german).toMatch(/^Kein Browser gefunden/);
  });
});
