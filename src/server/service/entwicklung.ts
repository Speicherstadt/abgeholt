/**
 * Rezepte entwickeln mit einem Agenten (MCP, Recht „entwickeln“): ein sichtbares Fenster je Rezept, in dem du dich
 * selbst anmeldest (Captcha, zweiter Faktor), während der Agent Seite und Netzwerk liest; dazu ein Testlauf, der
 * Rechnungen auflistet und eine zur Probe lädt, ohne etwas zu speichern. Die Sitzung des Fensters bleibt verschlüsselt
 * in settings unter „entwicklung:<id>“, damit Testläufe ohne neue Anmeldung gehen.
 * Teil von createService (../service.ts).
 */
import { eq } from "drizzle-orm";
import type { BrowserContext, Page, Response } from "playwright";
import { type OpenBrowser, openBrowser, type Session } from "../../recipe/browser.ts";
import type { InvoiceRef, Recipe } from "../../recipe/contract.ts";
import { executeRecipe } from "../../recipe/execute.ts";
import { settings } from "../db/schema.ts";
import { accountRow, loadSession, saveSession } from "./accounts.ts";
import { type Ctx, ServiceError } from "./context.ts";
import { testlaufMerken } from "./einreichen.ts";
import { mailCodeFor, readAccess } from "./runs.ts";

interface Anfrage {
  methode: string;
  url: string;
  status: number;
  art: string;
  inhalt: string;
}

interface Portal {
  opened: OpenBrowser;
  context: BrowserContext;
  page: Page;
  anfragen: Anfrage[];
  /** Antworten mit Daten (fetch, xhr, Dokument), neueste zuletzt, zum Nachlesen des Inhalts */
  antworten: Map<string, Response>;
}

const portale = new WeakMap<Ctx, Map<string, Portal>>();
const offen = (c: Ctx) => {
  const vorhanden = portale.get(c);
  if (vorhanden) return vorhanden;
  const neu = new Map<string, Portal>();
  portale.set(c, neu);
  return neu;
};

const MAX_ANFRAGEN = 400;
const MAX_ANTWORTEN = 150;
const kuerzen = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max)}\n… (${text.length - max} Zeichen gekürzt)` : text;

const schluessel = (id: string) => `entwicklung:${id}`;

async function sitzungLaden(c: Ctx, id: string): Promise<Session | null> {
  const row = c.db
    .select()
    .from(settings)
    .where(eq(settings.key, schluessel(id)))
    .get();
  if (!row) return null;
  const { state } = await c.cipher.decrypt(row.valueCiphertext);
  return state ? (JSON.parse(state) as Session) : null;
}

async function sitzungSpeichern(c: Ctx, id: string, session: Session) {
  const valueCiphertext = await c.cipher.encrypt({ state: JSON.stringify(session) });
  c.db
    .insert(settings)
    .values({ key: schluessel(id), valueCiphertext, updatedAt: c.iso() })
    .onConflictDoUpdate({ target: settings.key, set: { valueCiphertext, updatedAt: c.iso() } })
    .run();
}

const pruefeKennung = (id: string) => {
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(id))
    throw new ServiceError(400, "Kennung: Kleinbuchstaben, Ziffern und -, etwa stadtwerke-xy");
};

function portalOderFehler(c: Ctx, id: string): Portal {
  const portal = offen(c).get(id);
  if (!portal)
    throw new ServiceError(
      409,
      `Kein Fenster für „${id}“ offen; zuerst portal_oeffnen (oder es wurde geschlossen)`,
    );
  return portal;
}

/** Öffnet das Portal sichtbar (oder geht im offenen Fenster zur Adresse); anmelden tut sich der Mensch selbst */
export async function openPortal(c: Ctx, id: string, url: string) {
  pruefeKennung(id);
  if (!/^https:\/\//.test(url)) throw new ServiceError(400, "Adresse muss mit https:// beginnen");
  const vorhanden = offen(c).get(id);
  if (vorhanden && !vorhanden.page.isClosed()) {
    await vorhanden.page.goto(url).catch(() => {});
    return seiteKurz(vorhanden);
  }
  const opened = await openBrowser(c.options.browser ?? {}, { headless: false });
  const context = await opened.newContext(await sitzungLaden(c, id));
  const page = await context.newPage();
  const portal: Portal = { opened, context, page, anfragen: [], antworten: new Map() };
  context.on("response", (r) => {
    const art = r.request().resourceType();
    portal.anfragen.push({
      methode: r.request().method(),
      url: r.url(),
      status: r.status(),
      art,
      inhalt: r.headers()["content-type"]?.split(";")[0] ?? "",
    });
    if (portal.anfragen.length > MAX_ANFRAGEN) portal.anfragen.shift();
    if (art === "fetch" || art === "xhr" || art === "document") {
      portal.antworten.delete(r.url());
      portal.antworten.set(r.url(), r);
      if (portal.antworten.size > MAX_ANTWORTEN)
        portal.antworten.delete(portal.antworten.keys().next().value!);
    }
  });
  // Nach jedem Laden die Sitzung sichern: schließt der Mensch das Fenster, bleibt die Anmeldung erhalten
  page.on("load", () => {
    void context
      .storageState()
      .then((s) => sitzungSpeichern(c, id, s))
      .catch(() => {});
  });
  page.on("close", () => {
    offen(c).delete(id);
    void opened.close();
  });
  offen(c).set(id, portal);
  await page.goto(url).catch(() => {});
  await page.bringToFront().catch(() => {});
  return seiteKurz(portal);
}

const seiteKurz = async (p: Portal) => ({ url: p.page.url(), titel: await p.page.title() });

/** Was gerade im Fenster steht: Adresse, Titel und die Seite als Barrierefreiheitsbaum (Text, Links, Felder) */
export async function readPortalPage(c: Ctx, id: string) {
  const portal = portalOderFehler(c, id);
  const baum = await portal.page
    .locator("body")
    .ariaSnapshot({ timeout: 10_000 })
    .catch((e: unknown) => `(Seite nicht lesbar: ${e instanceof Error ? e.message : String(e)})`);
  return { ...(await seiteKurz(portal)), seite: kuerzen(baum, 30_000) };
}

/** Letzte Anfragen des Fensters; Vorgabe nur Daten (fetch, xhr) und Seiten */
export function readPortalNetwork(c: Ctx, id: string, input: { filter?: string; alle?: boolean }) {
  const portal = portalOderFehler(c, id);
  const f = input.filter?.toLowerCase();
  return portal.anfragen
    .filter((a) => input.alle || ["fetch", "xhr", "document"].includes(a.art))
    .filter((a) => !f || a.url.toLowerCase().includes(f))
    .slice(-100)
    .map((a) => ({ ...a, url: kuerzen(a.url, 400) }));
}

/** Inhalt einer Antwort aus dem Netzwerk (JSON, HTML, Text), gekürzt */
export async function readPortalResponse(c: Ctx, id: string, url: string) {
  const portal = portalOderFehler(c, id);
  const antwort =
    portal.antworten.get(url) ??
    [...portal.antworten.entries()].reverse().find(([u]) => u.includes(url))?.[1];
  if (!antwort)
    throw new ServiceError(404, "Keine solche Antwort; portal_netzwerk zeigt die Adressen");
  const typ = antwort.headers()["content-type"] ?? "";
  if (!/json|text|html|xml|javascript/.test(typ))
    return { url: antwort.url(), status: antwort.status(), typ, inhalt: "(keine Textdaten)" };
  const text = await antwort.text().catch(() => "(Inhalt nicht mehr verfügbar)");
  return { url: antwort.url(), status: antwort.status(), typ, inhalt: kuerzen(text, 40_000) };
}

/** Sitzung sichern und das Fenster schließen */
export async function closePortal(c: Ctx, id: string) {
  const portal = offen(c).get(id);
  if (!portal) return { geschlossen: false };
  await portal.context
    .storageState()
    .then((s) => sitzungSpeichern(c, id, s))
    .catch(() => {});
  offen(c).delete(id);
  await portal.context.close().catch(() => {});
  await portal.opened.close();
  return { geschlossen: true };
}

/** Schließt alle Fenster (beim Beenden) */
export async function closeAllPortals(c: Ctx) {
  await Promise.all([...offen(c).keys()].map((id) => closePortal(c, id)));
}

/**
 * Testlauf: listet die Rechnungen ab `since` und lädt bis zu zwei zur Probe, ohne etwas zu speichern. Mit `konto` mit
 * Geheimnissen, Zugangsdaten und Sitzung dieses Kontos (für API-Rezepte nötig), sonst mit der Sitzung des Fensters.
 */
export async function testRecipe(
  c: Ctx,
  id: string,
  input: { since?: string; konto?: string | null } = {},
) {
  const loaded = c.recipes.get(id);
  if (!loaded) {
    const fehler = c.state.eigeneFehler.find((e) => e.id === id);
    throw new ServiceError(
      400,
      fehler
        ? `Rezept lädt nicht: ${fehler.message}`
        : `Kein Rezept „${id}“; zuerst rezept_speichern`,
    );
  }
  const recipe = loaded.recipe;
  const account = input.konto ? accountRow(c, input.konto) : null;
  if (account && account.recipeId !== id)
    throw new ServiceError(400, `Das Konto nutzt das Rezept „${account.recipeId}“, nicht „${id}“`);
  if (!account && (recipe.secrets ?? []).length > 0)
    throw new ServiceError(
      400,
      "Das Rezept braucht Geheimnisse (Token …): in Abgeholt ein Konto damit anlegen, die Werte dort eintragen und den Test mit konto wiederholen",
    );

  // Offenes Fenster: dessen aktuelle Sitzung nehmen
  const portal = offen(c).get(id);
  if (portal) await portal.context.storageState().then((s) => sitzungSpeichern(c, id, s));

  const zugang = account ? await readAccess(c, account) : { secrets: {}, credentials: null };
  const log: string[] = [];
  const gelistet: InvoiceRef[] = [];
  const proben: { id: string; art: string; bytes: number; dateiname: string | null }[] = [];
  const probe = {
    ...recipe,
    listInvoices: async (ctx: never, options: { since: string }) => {
      const liste = await (recipe.listInvoices as (c: never, o: unknown) => Promise<InvoiceRef[]>)(
        ctx,
        options,
      );
      gelistet.push(...liste);
      return liste;
    },
  } as Recipe;
  const since =
    input.since ?? new Date(c.now().getTime() - 365 * 86_400_000).toISOString().slice(0, 10);
  const result = await executeRecipe({
    recipe: probe,
    secrets: zugang.secrets,
    credentials: zugang.credentials,
    session: account ? await loadSession(c, account) : await sitzungLaden(c, id),
    onSession: (s) => (account ? saveSession(c, account.id, s) : sitzungSpeichern(c, id, s)),
    browser: c.options.browser,
    since,
    // Nach zwei Proben gilt der Rest als bekannt: der Test lädt nicht alles
    isKnown: () => proben.length >= 2,
    onInvoice: async (invoice, file) => {
      proben.push({
        id: invoice.id,
        art: file.kind,
        bytes: file.bytes.length,
        dateiname: file.filename ?? null,
      });
    },
    mailCode: mailCodeFor(c, log),
    log: (line) => log.push(line),
    fetch: c.options.fetch,
  });
  // Bestanden: für das Einreichen merken, gebunden an diesen Stand des Rezepts
  if (result.status === "ok" && gelistet.length > 0 && proben.length > 0)
    await testlaufMerken(c, id, gelistet.length, proben.length);
  return {
    status: result.status,
    hinweis:
      result.status === "login_required"
        ? "Nicht angemeldet: portal_oeffnen mit der Login-Seite, den Nutzer anmelden lassen, dann erneut testen"
        : result.status === "ok" && gelistet.length > 0 && proben.length > 0
          ? "Bestanden: Rechnungen gefunden und als Datei geladen"
          : result.status === "ok"
            ? "Lief durch, aber ohne Rechnung zum Prüfen; since früher setzen oder die Liste prüfen"
            : "Gescheitert: Schritt und Meldung in fehler",
    gefunden: gelistet.length,
    rechnungen: gelistet.slice(0, 15).map((i) => ({
      id: i.id,
      datum: i.date,
      betrag: i.total === undefined ? null : i.total / 100,
      waehrung: i.currency ?? "EUR",
      titel: i.title ?? null,
    })),
    proben,
    fehler: result.errors.map((e) => `Schritt „${e.step}“: ${e.message}`),
    protokoll: log.slice(-60),
  };
}
