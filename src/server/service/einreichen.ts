/**
 * Ein eigenes Rezept als Pull Request an Speicherstadt/abgeholt einreichen, aus der Oberfläche (nie über MCP oder ein
 * API-Token): erst auf persönliche Daten prüfen und einen bestandenen Testlauf des aktuellen Stands verlangen, dann
 * Anmeldung bei GitHub per Device Flow (der Nutzer bestätigt einen Code auf github.com), Fork, ein Commit mit recipe.ts
 * und README.md, Pull Request. Das Token lebt nur im Speicher und ist nach dem Einreichen weg.
 * Teil von createService (../service.ts).
 */
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { invoices, settings } from "../db/schema.ts";
import { type Ctx, ServiceError } from "./context.ts";
import { getRecipeSource } from "./eigene.ts";

/** OAuth App „Abgeholt“ der Organisation Speicherstadt (öffentlich; Device Flow braucht kein Secret) */
const CLIENT_ID = "Ov23liK5rpklUCRc18oW";
const ZIEL = process.env.ABGEHOLT_REZEPTE_REPO ?? "Speicherstadt/abgeholt";

export type Fund = { zeile: number; art: string; text: string };

/** Ein bestandener Testlauf: Stand des Rezepts (Hash) und was er gefunden hat, ohne Rechnungsnummern */
type Testlauf = { hash: string; am: string; gefunden: number; proben: number };

type Einreichung =
  | { status: "code"; code: string; adresse: string; bis: string }
  | { status: "laeuft"; schritt: string }
  | { status: "fertig"; pr: string }
  | { status: "fehler"; meldung: string };

const laufend = new WeakMap<Ctx, Map<string, Einreichung>>();
const einreichungen = (c: Ctx) => {
  const vorhanden = laufend.get(c);
  if (vorhanden) return vorhanden;
  const neu = new Map<string, Einreichung>();
  laufend.set(c, neu);
  return neu;
};

const hashVon = (quelle: string, readme: string | null) =>
  createHash("sha256")
    .update(quelle)
    .update("\0")
    .update(readme ?? "")
    .digest("hex");

/**
 * Persönliche Daten, die nicht in ein öffentliches Rezept gehören: Rechnungsnummern aus deiner Datenbank, IBAN,
 * E-Mail-Adressen (außer Beispiel- und noreply-Adressen) und lange Ziffernfolgen. Kein Beweis, dass nichts drin ist,
 * aber das Häufige; den Rest siehst du in der Vorschau.
 */
export function persoenlicheDaten(text: string, eigeneNummern: string[] = []): Fund[] {
  const funde: Fund[] = [];
  const nummern = eigeneNummern.filter((n) => n.length >= 6);
  for (const [i, zeile] of text.split("\n").entries()) {
    const fund = (art: string, treffer: string) =>
      funde.push({ zeile: i + 1, art, text: `${treffer.slice(0, 3)}…${treffer.slice(-2)}` });
    for (const n of nummern) if (zeile.includes(n)) fund("Rechnungsnummer aus deinem Konto", n);
    // Vierergruppen, mit oder ohne Leerzeichen; die letzte Gruppe darf kürzer sein (DE: 22 Zeichen)
    for (const m of zeile.matchAll(/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?\b/g))
      fund("IBAN", m[0]);
    for (const m of zeile.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)) {
      if (
        !/@(?:example\.|[\w-]+\.example|[\w.-]*\.test\b)|^(?:no-?reply|support|rechnung|billing)@/i.test(
          m[0],
        )
      )
        fund("E-Mail-Adresse", m[0]);
    }
    // Lange Ziffernfolgen (Kunden-, Vertrags-, Telefonnummern); Zahlen mit _ wie 30_000 sind Code
    for (const m of zeile.matchAll(/(?<![\w_.])\d{9,}(?![\w_])/g)) fund("lange Ziffernfolge", m[0]);
  }
  return funde;
}

const schluessel = (id: string) => `testlauf:${id}`;

/** Merkt sich einen bestandenen Testlauf (aus testRecipe), gebunden an den Stand des Rezepts */
export async function testlaufMerken(c: Ctx, id: string, gefunden: number, proben: number) {
  if (!c.state.eigene.has(id)) return;
  const { quelle, readme } = await getRecipeSource(c, id);
  const valueCiphertext = await c.cipher.encrypt({
    hash: hashVon(quelle, readme),
    am: c.iso(),
    gefunden: String(gefunden),
    proben: String(proben),
  });
  c.db
    .insert(settings)
    .values({ key: schluessel(id), valueCiphertext, updatedAt: c.iso() })
    .onConflictDoUpdate({ target: settings.key, set: { valueCiphertext, updatedAt: c.iso() } })
    .run();
}

async function testlauf(c: Ctx, id: string): Promise<Testlauf | null> {
  const row = c.db
    .select()
    .from(settings)
    .where(eq(settings.key, schluessel(id)))
    .get();
  if (!row) return null;
  const v = await c.cipher.decrypt(row.valueCiphertext);
  return {
    hash: v.hash ?? "",
    am: v.am ?? "",
    gefunden: Number(v.gefunden),
    proben: Number(v.proben),
  };
}

/** Was vor dem Einreichen zu sehen ist: Funde, Testlauf des aktuellen Stands, Titel, laufende Einreichung */
export async function getSubmission(c: Ctx, id: string) {
  if (!c.state.eigene.has(id)) throw new ServiceError(404, `Kein eigenes Rezept „${id}“`);
  const { quelle, readme } = await getRecipeSource(c, id);
  const nummern = c.db
    .select({ n: invoices.invoiceId })
    .from(invoices)
    .where(eq(invoices.recipeId, id))
    .all()
    .map((r) => r.n);
  const test = await testlauf(c, id);
  const aktuell = test?.hash === hashVon(quelle, readme) ? test : null;
  return {
    id,
    reparatur: c.eingebaut.has(id),
    titel: titelFuer(c, id),
    funde: [
      ...persoenlicheDaten(quelle, nummern).map((f) => ({ ...f, datei: "recipe.ts" })),
      ...persoenlicheDaten(readme ?? "", nummern).map((f) => ({ ...f, datei: "README.md" })),
    ],
    readme: readme !== null,
    testlauf: aktuell && { am: aktuell.am, gefunden: aktuell.gefunden, proben: aktuell.proben },
    einreichung: einreichungen(c).get(id) ?? null,
  };
}

function titelFuer(c: Ctx, id: string) {
  const name = c.recipes.get(id)?.recipe.name ?? id;
  return c.eingebaut.has(id) ? `Rezept ${name}: Reparatur` : `Rezept: ${name}`;
}

/**
 * Startet das Einreichen: prüft die Bedingungen, holt bei GitHub einen Code für den Nutzer und wartet im Hintergrund
 * auf seine Bestätigung. `funde_geprueft`: Der Nutzer hat die Funde angesehen und bestätigt, dass es keine
 * persönlichen Daten sind.
 */
export async function startSubmission(c: Ctx, id: string, input: { fundeGeprueft: boolean }) {
  const stand = await getSubmission(c, id);
  if (!stand.readme)
    throw new ServiceError(400, "Zum Einreichen braucht das Rezept eine README.md");
  if (!stand.testlauf)
    throw new ServiceError(
      400,
      "Erst testen: Der aktuelle Stand des Rezepts hat keinen bestandenen Testlauf",
    );
  if (stand.funde.length > 0 && !input.fundeGeprueft)
    throw new ServiceError(
      400,
      "Erst die Funde prüfen und bestätigen, dass es keine persönlichen Daten sind",
    );
  const laufende = stand.einreichung;
  if (laufende && (laufende.status === "code" || laufende.status === "laeuft"))
    throw new ServiceError(409, "Das Rezept wird schon eingereicht");

  const f = c.options.fetch ?? fetch;
  const antwort = await f("https://github.com/login/device/code", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: CLIENT_ID, scope: "public_repo" }),
  });
  const geraet = (await antwort.json().catch(() => null)) as {
    device_code?: string;
    user_code?: string;
    verification_uri?: string;
    expires_in?: number;
    interval?: number;
  } | null;
  if (!antwort.ok || !geraet?.device_code || !geraet.user_code)
    throw new ServiceError(400, `GitHub hat keinen Code geliefert (HTTP ${antwort.status})`);
  const bis = new Date(c.now().getTime() + (geraet.expires_in ?? 900) * 1000);
  einreichungen(c).set(id, {
    status: "code",
    code: geraet.user_code,
    adresse: geraet.verification_uri ?? "https://github.com/login/device",
    bis: bis.toISOString(),
  });
  void warten(c, id, geraet.device_code, geraet.interval ?? 5, bis).catch((error: unknown) =>
    einreichungen(c).set(id, {
      status: "fehler",
      meldung: error instanceof Error ? error.message : String(error),
    }),
  );
  return getSubmission(c, id);
}

/** Fragt GitHub im Takt, bis der Nutzer den Code bestätigt hat, und reicht dann ein */
async function warten(c: Ctx, id: string, geraet: string, takt: number, bis: Date) {
  const f = c.options.fetch ?? fetch;
  let pause = takt;
  while (c.now() < bis) {
    await Bun.sleep(pause * 1000);
    const antwort = await f("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: CLIENT_ID,
        device_code: geraet,
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      }),
    });
    const json = (await antwort.json().catch(() => ({}))) as {
      access_token?: string;
      error?: string;
      interval?: number;
    };
    if (json.access_token) return einreichen(c, id, json.access_token);
    if (json.error === "slow_down") pause = json.interval ?? pause + 5;
    else if (json.error === "access_denied") throw new Error("Bei GitHub abgelehnt");
    else if (json.error && json.error !== "authorization_pending")
      throw new Error(`GitHub: ${json.error}`);
  }
  throw new Error("Der Code ist abgelaufen, bitte noch einmal einreichen");
}

/** Fork, Zweig, ein Commit mit recipe.ts und README.md, Pull Request; das Token verlässt diese Funktion nicht */
async function einreichen(c: Ctx, id: string, token: string) {
  const f = c.options.fetch ?? fetch;
  const schritt = (s: string) => einreichungen(c).set(id, { status: "laeuft", schritt: s });
  const gh = async <T>(methode: string, pfad: string, body?: unknown): Promise<T> => {
    const r = await f(`https://api.github.com${pfad}`, {
      method: methode,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = (await r.json().catch(() => ({}))) as T & { message?: string };
    if (!r.ok) throw new Error(`GitHub ${methode} ${pfad}: ${json.message ?? r.status}`);
    return json;
  };

  const { quelle, readme } = await getRecipeSource(c, id);
  const stand = await getSubmission(c, id);
  schritt("Konto lesen");
  const { login } = await gh<{ login: string }>("GET", "/user");
  const [, repo] = ZIEL.split("/");
  schritt("Fork anlegen");
  await gh("POST", `/repos/${ZIEL}/forks`, { default_branch_only: true });
  const fork = `${login}/${repo}`;
  for (let i = 0; i < 20; i++) {
    const ok = await gh("GET", `/repos/${fork}`).then(
      () => true,
      () => false,
    );
    if (ok) break;
    await Bun.sleep(2000);
  }
  schritt("Zweig anlegen");
  const basis = await gh<{ object: { sha: string } }>("GET", `/repos/${ZIEL}/git/ref/heads/main`);
  const commitBasis = await gh<{ tree: { sha: string } }>(
    "GET",
    `/repos/${ZIEL}/git/commits/${basis.object.sha}`,
  );
  const zweig = `rezept-${id}-${c.now().getTime().toString(36)}`;
  await gh("POST", `/repos/${fork}/git/refs`, {
    ref: `refs/heads/${zweig}`,
    sha: basis.object.sha,
  });
  schritt("Rezept hochladen");
  const baum = await gh<{ sha: string }>("POST", `/repos/${fork}/git/trees`, {
    base_tree: commitBasis.tree.sha,
    tree: [
      { path: `recipes/${id}/recipe.ts`, mode: "100644", type: "blob", content: quelle },
      { path: `recipes/${id}/README.md`, mode: "100644", type: "blob", content: readme ?? "" },
    ],
  });
  const commit = await gh<{ sha: string }>("POST", `/repos/${fork}/git/commits`, {
    message: `${stand.titel}\n\nEingereicht aus Abgeholt.`,
    tree: baum.sha,
    parents: [basis.object.sha],
  });
  await gh("PATCH", `/repos/${fork}/git/refs/heads/${zweig}`, { sha: commit.sha });
  schritt("Pull Request öffnen");
  const pr = await gh<{ html_url: string }>("POST", `/repos/${ZIEL}/pulls`, {
    title: stand.titel,
    head: `${login}:${zweig}`,
    base: "main",
    body: prText(stand),
    maintainer_can_modify: true,
  });
  einreichungen(c).set(id, { status: "fertig", pr: pr.html_url });
}

function prText(stand: Awaited<ReturnType<typeof getSubmission>>) {
  const t = stand.testlauf;
  return [
    "## Was",
    "",
    stand.reparatur
      ? `Reparatur des Rezepts \`${stand.id}\`, eingereicht aus Abgeholt.`
      : `Neues Rezept \`${stand.id}\`, eingereicht aus Abgeholt.`,
    "",
    "## Geprüft",
    "",
    t
      ? `Testlauf in Abgeholt am ${t.am.slice(0, 10)}: ${t.gefunden} Rechnungen gefunden, ${t.proben} zur Probe als Datei geladen.`
      : "Kein Testlauf.",
    "Vor dem Einreichen auf persönliche Daten geprüft (Rechnungsnummern aus dem Konto, IBAN, E-Mail, lange Ziffernfolgen).",
    "",
    "Bitte vor dem Merge prüfen: Ein Rezept läuft mit den Rechten der App.",
  ].join("\n");
}
