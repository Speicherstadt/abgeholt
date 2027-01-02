/**
 * Login-Fenster erkennt die Anmeldeseiten von eBay und Amazon (#195): Dort darf es nicht prüfen, sonst bricht die
 * Prüfung die Anmeldung ab. eBay trägt „signin“ nur im Servernamen (signin.ebay.de/ws/eBayISAPI.dll), Amazons
 * Passwortseite liegt unter /ax/claim. Ein lokaler Server und headless Chromium über CDP, ohne Portal; Chromium löst
 * *.localhost selbst auf 127.0.0.1 auf. Ebenso die Seiten für vergessene Zugangsdaten (MacPaw ID, GitHub, Skool,
 * Proton, Booking.com, NetCologne): Wer dorthin wechselt, darf nicht wieder auf der Anmeldeseite landen.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type BrowserRecipe, defineBrowserRecipe } from "../src/recipe/contract.ts";
import { interactiveLogin } from "../src/recipe/login-window.ts";
import { launchCdpBrowser } from "./cdp-browser.ts";

let cdp: Awaited<ReturnType<typeof launchCdpBrowser>>;
let cdpEndpoint: string;
let server: Server;
let port: number;
const requests: string[] = [];

/** Anmeldeseite, die `after` ms (sonst kurz) nach dem Laden zu `to` wechselt, wie ein Klick oder eine Anmeldung */
const signInPage = `<html><body><script>
  const query = new URLSearchParams(location.search);
  const go = () => location.assign(query.get("to"));
  addEventListener("load", () => setTimeout(go, Number(query.get("after") ?? 200)));
</script></body></html>`;

beforeAll(async () => {
  cdp = await launchCdpBrowser("login-window-pages");
  cdpEndpoint = cdp.endpoint;
  server = createServer((req, res) => {
    requests.push(req.url ?? "");
    res.writeHead(200, { "content-type": "text/html" });
    res.end(req.url?.includes("/sign-in?") ? signInPage : "<html><body>ok</body></html>");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as AddressInfo).port;
});
afterAll(async () => {
  server.closeAllConnections();
  server.close();
  await cdp.close();
});

/** Öffnet das Fenster auf `loginUrl`; die Frist reicht sonst für zwei Durchläufe der Schleife (alle 1,5 s) */
function openWindow(loginUrl: string, isLoggedIn: BrowserRecipe["isLoggedIn"], timeoutMs = 3500) {
  const recipe = defineBrowserRecipe({
    id: "seiten-de",
    name: "Seiten",
    version: "1.0.0",
    loginUrl,
    isLoggedIn,
    async listInvoices() {
      return [];
    },
    async download() {
      throw new Error("nicht gebraucht");
    },
  });
  return interactiveLogin({ recipe, session: null, browser: { cdpEndpoint }, timeoutMs });
}

/** Wie oft das Fenster auf der Seite `loginUrl` prüft; die Prüfung gelingt dabei immer */
async function checksOn(loginUrl: string) {
  let checks = 0;
  const result = await openWindow(loginUrl, async () => {
    checks += 1;
    return true;
  });
  return { checks, status: result.status };
}

describe("Login-Fenster: Anmeldeseiten", () => {
  it.each([
    ["„signin“ nur im Servernamen (eBay)", "signin.localhost", "/ws/eBayISAPI.dll"],
    ["„login“ nur im Servernamen (AliExpress)", "login.localhost", "/"],
    ["Passwortseite unter /ax/claim (Amazon)", "127.0.0.1", "/ax/claim"],
    // BRUdirekt: Alles vor der Anmeldung liegt unter /np_anmeldung/, der angemeldete Bereich unter /np_dienste/
    ["Anmeldung (BRUdirekt)", "127.0.0.1", "/np_anmeldung/index.html?sap-language=DE"],
    [
      "Kennwort vergessen (BRUdirekt)",
      "127.0.0.1",
      "/np_anmeldung/index.html#/RequestResetPassword",
    ],
    ["Registrieren (BRUdirekt)", "127.0.0.1", "/np_anmeldung/index.html#/RegisterWith/beispiel/1"],
    ["Datenschutz (BRUdirekt)", "127.0.0.1", "/np_anmeldung/index.html#/Datenschutz"],
  ])("%s: hier wird nicht geprüft", async (_name, host, path) => {
    expect(await checksOn(`http://${host}:${port}${path}`)).toEqual({
      checks: 0,
      status: "timeout",
    });
  });

  it.each([
    // account.proton.me und account.setapp.com sind angemeldete Bereiche
    ["Kontobereich unter account.…", "account.localhost", "/konto"],
    ["Anmeldewort nur als Teil eines Namens", "oauthority.localhost", "/konto"],
    ["Name endet nur auf ein Anmeldewort", "myauth.localhost", "/konto"],
    ["angemeldeter Bereich (BRUdirekt)", "127.0.0.1", "/np_dienste/index.html#/Startseite~/"],
    // Backblaze etwa wirbt mit „Disaster Recovery“
    ["„recovery“ nur als Teil eines Pfadteils", "127.0.0.1", "/disaster-recovery"],
    ["„recovery“ nur als Anfang eines Pfadteils", "127.0.0.1", "/recovery-plan"],
  ])("%s: hier wird geprüft", async (_name, host, path) => {
    expect(await checksOn(`http://${host}:${port}${path}`)).toEqual({ checks: 1, status: "ok" });
  });

  it("führt die Prüfung auf den Anmeldeserver, lädt das Fenster nicht neu", async () => {
    requests.length = 0;
    // Wie eBay ohne Sitzung: Die Bestellseite leitet auf den Anmeldeserver um
    await openWindow(`http://127.0.0.1:${port}/bestellungen`, async ({ page }) => {
      await page.goto(`http://signin.localhost:${port}/ws/eBayISAPI.dll`);
      return false;
    });
    expect(requests.filter((url) => url === "/bestellungen")).toHaveLength(1);
  });

  // BRUdirekt: Die Prüfung scheitert, wenn „Abmelden“ nicht rechtzeitig erscheint; der Nutzer meldet sich noch einmal an
  it("zweite Anmeldung endet auf derselben Seite wie die erste: hier wird wieder geprüft", async () => {
    const checkedPages: string[] = [];
    // Nach 3 s: Das Fenster sieht die Anmeldeseite auch unter Last (alle 1,5 s)
    const signIn = "/np_anmeldung/sign-in?to=/np_dienste/index.html&after=3000";
    const result = await openWindow(
      `http://127.0.0.1:${port}${signIn}`,
      async ({ page }) => {
        checkedPages.push(new URL(page.url()).pathname);
        return checkedPages.length > 1;
      },
      25_000,
    );
    expect({ checkedPages, status: result.status }).toEqual({
      checkedPages: ["/np_dienste/index.html", "/np_dienste/index.html"],
      status: "ok",
    });
  });

  // Proton: /vpn/login wechselt per Skript zu /vpn, dort steht nur das Formular
  it("Anmeldeseite wechselt erst nach einer Weile von selbst: das Fenster lädt sie nicht immer wieder", async () => {
    const checkedPages: string[] = [];
    const signIn = "/login/sign-in?to=/vpn&after=2000";
    requests.length = 0;
    await openWindow(
      `http://127.0.0.1:${port}${signIn}`,
      async ({ page }) => {
        checkedPages.push(new URL(page.url()).pathname);
        return false;
      },
      8000,
    );
    expect(checkedPages).toEqual(["/vpn"]);
    expect(requests.filter((url) => url === signIn)).toHaveLength(2);
  });

  it.each([
    ["MacPaw ID", "/recovery?flow=1"],
    ["MacPaw ID auf Deutsch", "/de/recovery?flow=1"],
    ["GitHub", "/password_reset"],
    ["GitHub, Link aus der E-Mail", "/password_reset/beispiel"],
    ["Skool und Proton", "/reset-password"],
    ["Proton, Benutzername vergessen", "/forgot-username"],
    ["Booking.com", "/account-recovery/options?op_token=beispiel"],
    ["NetCologne", "/passwort"],
  ])("Zugangsdaten vergessen (%s): das Fenster bleibt auf der Seite", async (_name, path) => {
    const signIn = `/sign-in?to=${encodeURIComponent(path)}`;
    const checkedPages: string[] = [];
    requests.length = 0;
    const result = await openWindow(`http://127.0.0.1:${port}${signIn}`, async ({ page }) => {
      checkedPages.push(page.url());
      return false;
    });
    expect(requests.filter((url) => url !== "/favicon.ico")).toEqual([signIn, path]);
    expect(checkedPages).toEqual([]);
    expect(result.status).toBe("timeout");
  });
});

/**
 * Anmeldung auf einer Seite ohne Anmeldewort in der Adresse, wie bei sim.de (/): Das Fenster prüft einmal und lädt sie
 * neu, erst dann wechselt der Nutzer zu `target`. `signedIn`: ob er dort angemeldet ist. `duringCheck`: Er wechselt schon
 * während der ersten Prüfung. `reached`: ob der Wechsel angekommen ist.
 */
async function switchTo(
  target: string,
  { signedIn = false, duringCheck = false }: { signedIn?: boolean; duringCheck?: boolean } = {},
) {
  const checkedPages: string[] = [];
  const visited: string[] = [];
  const recipe = defineBrowserRecipe({
    id: "hash-de",
    name: "Hash",
    version: "1.0.0",
    loginUrl: `http://127.0.0.1:${port}/start`,
    async isLoggedIn({ page }) {
      const { pathname, hash } = new URL(page.url());
      checkedPages.push(pathname + hash);
      if (checkedPages.length === 1) {
        page.on("framenavigated", (frame) => visited.push(frame.url()));
        const change = () => page.evaluate((to) => location.assign(to), target);
        if (duringCheck) await change();
        else page.once("load", () => void change());
      }
      return signedIn && checkedPages.length > 1;
    },
    async listInvoices() {
      return [];
    },
    async download() {
      throw new Error("nicht gebraucht");
    },
  });
  requests.length = 0;
  const result = await interactiveLogin({
    recipe,
    session: null,
    browser: { cdpEndpoint },
    timeoutMs: 3500,
  });
  const loads = requests.filter((url) => url === "/start").length;
  const reached = visited.includes(new URL(target, recipe.loginUrl).href);
  return { checkedPages, loads, reached, status: result.status };
}

describe("Login-Fenster: nur der Teil nach # wechselt", () => {
  it.each([
    ["Passwort vergessen (sim.de, smartmobil, handyvertrag.de)", "#sendPasswordNotification-tab"],
    ["Benutzername vergessen (sim.de, smartmobil, handyvertrag.de)", "#lostLoginName-tab"],
    ["Zwei-Faktor aktivieren (sim.de, smartmobil, handyvertrag.de)", "#2Faktor-tab"],
    ["zurück zur Anmeldung (sim.de, smartmobil, handyvertrag.de)", "#tab1362439021"],
  ])("%s: das Fenster bleibt auf der Seite", async (_name, hash) => {
    expect(await switchTo(hash)).toEqual({
      checkedPages: ["/start"],
      loads: 2,
      reached: true,
      status: "timeout",
    });
  });

  it("Wechsel schon während der Prüfung: danach lädt das Fenster nicht noch einmal", async () => {
    expect(await switchTo("#lostLoginName-tab", { duringCheck: true })).toEqual({
      checkedPages: ["/start"],
      loads: 2,
      reached: true,
      status: "timeout",
    });
  });

  it.each([
    ["Hash-Route mit Schrägstrich", "#/rechnungen", "/start#/rechnungen"],
    ["Hash-Route ohne Schrägstrich", "#rechnungen", "/start#rechnungen"],
    ["Reiter des Kontos", "#tab2", "/start#tab2"],
    // Nach dem Absenden kann der Reiter in der Adresse stehen bleiben
    ["andere Seite mit Reiter der Anmeldeseite", "/konto#tab1362439021", "/konto#tab1362439021"],
  ])("angemeldet, %s: hier wird geprüft", async (_name, target, page) => {
    expect(await switchTo(target, { signedIn: true })).toEqual({
      checkedPages: ["/start", page],
      loads: 2,
      reached: true,
      status: "ok",
    });
  });
});
