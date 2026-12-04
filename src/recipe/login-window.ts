/**
 * Login-Fenster: öffnet die Login-Seite des Portals sichtbar mit der Sitzung des Kontos. Der Nutzer
 * meldet sich selbst an (2FA, Captcha, Passkey); sobald die Seite den Login-Ablauf verlässt, prüft
 * `isLoggedIn` des Rezepts, ob es geklappt hat. Dann liefert es die neue Sitzung und schließt.
 */
import type { BrowserContext } from "playwright";
import { type BrowserSettings, openBrowser, type Session } from "./browser.ts";
import type { BrowserRecipe } from "./contract.ts";
import { baseContext, browserContext } from "./execute.ts";

export type LoginResult =
  | { status: "ok"; session: Session }
  | { status: "cancelled" | "timeout" | "failed"; message: string };

/** Seiten, auf denen der Login noch läuft: dort nicht prüfen, sonst bricht die Prüfung ihn ab. */
const loginFlow =
  /(log-?in|sign-?in|sign_in|session|two-factor|2fa|mfa|otp|verify|verif|challenge|auth|captcha|passkey|webauthn|ap\/)/i;

export async function interactiveLogin(options: {
  recipe: BrowserRecipe;
  session: Session | null;
  browser?: BrowserSettings;
  timeoutMs?: number;
  signal?: AbortSignal;
  log?(line: string): void;
}): Promise<LoginResult> {
  const { recipe } = options;
  const log = options.log ?? (() => {});
  const opened = await openBrowser(options.browser ?? {}, {
    headless: false,
    recipeId: recipe.id,
  });
  let context: BrowserContext | undefined;
  try {
    context = await opened.newContext(options.session);
    const page = await context.newPage();
    const ctx = browserContext(baseContext(recipe, { secrets: {}, log }), page, context);
    let closed = false;
    page.on("close", () => {
      closed = true;
    });
    await page.goto(recipe.loginUrl);
    await page.bringToFront().catch(() => {});

    const deadline = Date.now() + (options.timeoutMs ?? 10 * 60_000);
    let checkedUrl = "";
    while (Date.now() < deadline) {
      if (options.signal?.aborted) return { status: "cancelled", message: "Abgebrochen" };
      if (closed)
        return {
          status: "cancelled",
          message: "Fenster geschlossen, bevor die Anmeldung fertig war",
        };
      await new Promise((r) => setTimeout(r, 1500));
      if (closed) continue;
      const url = page.url();
      if (url === checkedUrl || loginFlow.test(new URL(url).pathname)) continue;
      await page.waitForLoadState("load").catch(() => {});
      checkedUrl = url;
      let ok = false;
      try {
        ok = await recipe.isLoggedIn(ctx);
      } catch (error) {
        log(
          `Prüfung nach Seitenwechsel: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      if (ok) return { status: "ok", session: await context.storageState() };
      // Noch nicht angemeldet: zurück zur Login-Seite, wenn die Prüfung woanders hingeführt hat
      checkedUrl = page.url();
      if (loginFlow.test(new URL(checkedUrl).pathname) === false)
        await page.goto(recipe.loginUrl).catch(() => {});
    }
    return { status: "timeout", message: "Keine Anmeldung in 10 Minuten" };
  } catch (error) {
    return {
      status: "failed",
      message: error instanceof Error ? error.message.split("\n")[0]! : String(error),
    };
  } finally {
    await context?.close().catch(() => {});
    await opened.close();
  }
}
