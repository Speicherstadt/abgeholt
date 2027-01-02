/**
 * Login-Fenster: öffnet die Login-Seite des Portals sichtbar mit der Sitzung des Kontos. Der Nutzer
 * meldet sich selbst an (2FA, Captcha, Passkey); sobald die Seite den Login-Ablauf verlässt, prüft
 * `isLoggedIn` des Rezepts, ob es geklappt hat. Dann liefert es die neue Sitzung und schließt.
 */
import type { BrowserContext, Page } from "playwright";
import { BrowserMissingError, type BrowserSettings, openBrowser, type Session } from "./browser.ts";
import type { BrowserRecipe, LoginMethod } from "./contract.ts";
import { baseContext, browserContext } from "./execute.ts";
import { offeredLoginMethods } from "./login-methods.ts";

/**
 * Ergebnis des Login-Fensters. Ohne Erfolg: die deutsche Meldung und ihr Code, den die Oberfläche übersetzt
 * (Liste in src/server/service/error-codes.ts, Issue #80); bei einem anderen Fehler dessen Meldung roh als `detail`.
 */
export type LoginResult =
  | { status: "ok"; session: Session }
  | {
      status: "cancelled" | "timeout" | "failed";
      messageCode:
        | "login_browser_missing"
        | "login_cancelled"
        | "login_window_closed"
        | "login_timeout"
        | "login_failed";
      message: string;
      detail?: string;
    };

/** Seiten, auf denen der Login noch läuft: dort nicht prüfen, sonst bricht die Prüfung ihn ab. */
const loginFlow =
  /(log-?in|sign-?in|sign_in|session|two-factor|2fa|mfa|otp|verify|verif|challenge|auth|captcha|passkey|webauthn|ap\/|\/ax\/)/i;
/**
 * Server, die nur der Anmeldung dienen (signin.ebay.de, dort steht im Pfad nichts davon). Nur der ganze erste Namensteil:
 * account.proton.me etwa ist der angemeldete Bereich.
 */
const loginHost = /^(log-?in|sign-?in|auth)\./i;
/**
 * Seiten für vergessene Zugangsdaten: id.macpaw.com/recovery, github.com/password_reset, www.skool.com/reset-password,
 * account.proton.me/reset-password und /forgot-username, account.booking.com/account-recovery/options,
 * www.meinekundenwelt.netcologne.de/passwort, auch mit Sprache davor (/de/recovery). Nur ganze Pfadteile:
 * /disaster-recovery etwa ist keine Anmeldung.
 */
const forgottenLogin =
  /\/(recovery|account-recovery|password_reset|reset-password|forgot-username|passwort)(\/|$)/i;

/**
 * BRUdirekt: Hier liegt alles vor der Anmeldung, auch Registrieren und Datenschutz. Zum angemeldeten Bereich
 * (/np_dienste/) führt nur die Anmeldung selbst, kein Skript wie bei Proton (/vpn/login zu /vpn).
 */
const beforeSignIn = /^\/np_anmeldung\//;

/** Neue Nutzungsbedingungen mitten in der Anmeldung: Der Nutzer liest sie, das Fenster darf sie nicht wegladen */
const termsPage = /\/(consent|terms)(\/|$)/i;

/** Seiten der Fremd-Anmeldungen; manche ihrer Pfade (login.live.com/ppsecure) erkennt `loginFlow` nicht */
const PROVIDER_HOSTS: Partial<Record<LoginMethod, string[]>> = {
  google: ["accounts.google.com", "gds.google.com"],
  apple: ["appleid.apple.com"],
  microsoft: ["login.microsoftonline.com", "login.live.com", "account.live.com"],
};

/** Läuft der Login auf dieser Seite noch? Bei Google, Apple und Microsoft immer, wenn das Rezept sie angibt */
export function inLoginFlow(recipe: BrowserRecipe, address: string): boolean {
  const { hostname, pathname } = new URL(address);
  const providers = offeredLoginMethods(recipe).flatMap((o) => PROVIDER_HOSTS[o.method] ?? []);
  return (
    providers.includes(hostname) ||
    loginHost.test(hostname) ||
    loginFlow.test(pathname) ||
    beforeSignIn.test(pathname) ||
    forgottenLogin.test(pathname) ||
    termsPage.test(pathname)
  );
}

/**
 * Wechsel nach #, die auf der Anmeldeseite bleiben: die Reiter von service.sim.de, service.smartmobil.de und
 * service.handyvertrag.de (Anmeldung, Passwort oder Benutzername vergessen, 2FA aktivieren). Nur diese: Bei anderen
 * Portalen kann eine Hash-Route der angemeldete Bereich sein, auch #tab2. Der Reiter „Anmeldung“ trägt bei jedem Laden
 * eine andere, lange Nummer (#tab1362439021).
 */
const loginPageHash = /#(tab\d{6,}|(sendPasswordNotification|lostLoginName|2Faktor)-tab)$/;

/** Adresse, an der das Fenster eine neue Seite erkennt */
function pageAddress(url: string): string {
  return url.replace(loginPageHash, "");
}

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
  let opened: Awaited<ReturnType<typeof openBrowser>>;
  try {
    opened = await openBrowser(options.browser ?? {}, { headless: false, recipeId: recipe.id });
  } catch (error) {
    // Kein Browser: eigener Code, die Oberfläche übersetzt den Text; ohne den Grund dahinter
    if (error instanceof BrowserMissingError)
      return { status: "failed", messageCode: "login_browser_missing", message: error.message };
    throw error;
  }
  let context: BrowserContext | undefined;
  const closed = new AbortController();
  try {
    context = await opened.newContext(options.session);
    const page = await context.newPage();
    page.on("close", () => closed.abort());
    await openLoginPage(page, recipe.loginUrl);
    await page.bringToFront().catch(() => {});

    const timeoutMs = options.timeoutMs ?? 10 * 60_000;
    const deadline = Date.now() + timeoutMs;
    const signal = windowSignal(timeoutMs, closed.signal, options.signal);
    const ctx = browserContext(baseContext(recipe, { secrets: {}, log, signal }), page, context);
    let checkedUrl = "";
    while (Date.now() < deadline) {
      const ended = endedByUser(closed.signal, options.signal);
      if (ended) return ended;
      await new Promise((r) => setTimeout(r, 1500));
      if (closed.signal.aborted) continue;
      const url = pageAddress(page.url());
      // Die nächste Anmeldung kann auf der Seite enden, auf der die letzte Prüfung gescheitert ist: dort wieder prüfen
      if (beforeSignIn.test(new URL(url).pathname)) checkedUrl = "";
      if (url === checkedUrl || inLoginFlow(recipe, url)) continue;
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
      checkedUrl = pageAddress(page.url());
      // Abgebrochen, geschlossen oder Frist vorbei: das Fenster endet oben in der Schleife, ohne die Login-Seite zu laden
      if (signal.aborted) continue;
      if (!inLoginFlow(recipe, checkedUrl)) await page.goto(recipe.loginUrl).catch(() => {});
    }
    return {
      status: "timeout",
      messageCode: "login_timeout",
      message: "Keine Anmeldung in 10 Minuten",
    };
  } catch (error) {
    // Scheitert das Laden, weil das Fenster zu ist, oder nach „Abbrechen“, zählt das statt des Fehlers
    const message = error instanceof Error ? error.message.split("\n")[0]! : String(error);
    const ended = endedByUser(closed.signal, options.signal);
    if (ended) return ended;
    return { status: "failed", messageCode: "login_failed", message, detail: message };
  } finally {
    await context?.close().catch(() => {});
    await opened.close();
  }
}

/** Ergebnis, wenn der Nutzer den Vorgang abgebrochen oder das Fenster geschlossen hat, sonst null */
function endedByUser(closed: AbortSignal, cancel: AbortSignal | undefined): LoginResult | null {
  if (cancel?.aborted)
    return { status: "cancelled", messageCode: "login_cancelled", message: "Abgebrochen" };
  if (closed.aborted)
    return {
      status: "cancelled",
      messageCode: "login_window_closed",
      message: "Fenster geschlossen, bevor die Anmeldung fertig war",
    };
  return null;
}

/** So lange wartet das Fenster nach net::ERR_ABORTED höchstens auf die Meldung, dass es geschlossen wurde */
const CLOSE_REPORT_MS = 1000;

/**
 * Lädt die Login-Seite. Schließt der Nutzer das Fenster dabei, meldet Playwright zuerst net::ERR_ABORTED und erst danach
 * das Schließen; darauf wartet es kurz. Der Fehlertext allein reicht nicht, ERR_ABORTED gibt es auch bei offenem Fenster
 * (HTTP 204). Bei anderen Fehlern wartet es nicht, sonst verdeckt ein Schließen der Fehlerseite den Grund.
 */
async function openLoginPage(page: Page, url: string): Promise<void> {
  try {
    await page.goto(url);
  } catch (error) {
    if (String(error).includes("net::ERR_ABORTED") && !page.isClosed())
      await page.waitForEvent("close", { timeout: CLOSE_REPORT_MS }).catch(() => {});
    throw error;
  }
}

/** Obergrenze für Timer: Node lässt längere sofort ablaufen oder wirft, Bun nicht */
const MAX_TIMER_MS = 2 ** 31 - 1;

/**
 * `ctx.signal` für `isLoggedIn` (wann es abbricht: `signal` in contract.ts). Eine Prüfung, die darauf achtet,
 * hält das Fenster dann nicht bis zu ihrer Rückkehr auf. Ungültige Fristen werfen nicht, damit das Fenster wie vorher
 * endet: negativ oder NaN sofort mit „Zeit abgelaufen“ (die Schleife läuft nicht), Infinity gar nicht von selbst.
 */
function windowSignal(
  timeoutMs: number,
  closed: AbortSignal,
  cancel: AbortSignal | undefined,
): AbortSignal {
  const signals = cancel ? [closed, cancel] : [closed];
  if (timeoutMs <= MAX_TIMER_MS) signals.push(AbortSignal.timeout(Math.max(0, timeoutMs)));
  return AbortSignal.any(signals);
}
