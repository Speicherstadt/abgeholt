/**
 * Zugang für KI-Assistenten (MCP) und Programme (REST) mit API-Tokens, wie in Haben: einschaltbar, Tokens mit Rechten,
 * nur einmal im Klartext gezeigt und als SHA-256 gespeichert, dazu ein Protokoll der letzten Aufrufe. Alles liegt
 * verschlüsselt in der Tabelle settings unter „zugang“. Teil von createService (../service.ts).
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { settings } from "../db/schema.ts";
import { type Ctx, ServiceError } from "./context.ts";

/**
 * lesen: Konten, Rechnungen, Zustellungen; abrufen: Abrufe starten, Codes beantworten, Zustellungen erneut senden;
 * entwickeln: eigene Rezepte schreiben und testen. Ein Rezept ist Code, der mit den Rechten der App läuft: Dieses
 * Recht gibt also Ausführung auf dem Rechner und ist nie vorausgewählt.
 */
export const TOKEN_SCOPES = ["lesen", "abrufen", "entwickeln"] as const;
export type TokenScope = (typeof TOKEN_SCOPES)[number];

const TOKEN_PREFIX = "abg_";
/** So viele Aufrufe merkt sich das Protokoll */
const PROTOKOLL = 50;

interface Token {
  id: string;
  name: string;
  /** Die ersten Zeichen zum Wiedererkennen, etwa „abg_x7Kq“ */
  prefix: string;
  hash: string;
  scopes: TokenScope[];
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export interface Aufruf {
  at: string;
  tokenId: string;
  /** Werkzeug (MCP) oder Methode und Pfad (REST) */
  was: string;
  ok: boolean;
  ms: number;
}

interface Zugang {
  enabled: boolean;
  tokens: Token[];
  calls: Aufruf[];
}

export interface Access {
  tokenId: string;
  name: string;
  scopes: TokenScope[];
}

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

async function laden(c: Ctx): Promise<Zugang> {
  const row = c.db.select().from(settings).where(eq(settings.key, "zugang")).get();
  if (!row) return { enabled: false, tokens: [], calls: [] };
  const { daten } = await c.cipher.decrypt(row.valueCiphertext);
  return JSON.parse(daten ?? "{}") as Zugang;
}

async function speichern(c: Ctx, zugang: Zugang) {
  const valueCiphertext = await c.cipher.encrypt({ daten: JSON.stringify(zugang) });
  c.db
    .insert(settings)
    .values({ key: "zugang", valueCiphertext, updatedAt: c.iso() })
    .onConflictDoUpdate({ target: settings.key, set: { valueCiphertext, updatedAt: c.iso() } })
    .run();
}

const tokenView = ({ hash: _hash, ...t }: Token) => t;

/** Für die Einstellungen: Schalter, Tokens ohne Hash, die letzten Aufrufe mit dem Namen des Tokens */
export async function getAccessSettings(c: Ctx) {
  const z = await laden(c);
  const namen = new Map(z.tokens.map((t) => [t.id, t.name]));
  return {
    enabled: z.enabled,
    tokens: z.tokens.map(tokenView),
    calls: z.calls.map((call) => ({ ...call, tokenName: namen.get(call.tokenId) ?? null })),
  };
}

export async function setAccessEnabled(c: Ctx, enabled: boolean) {
  const z = await laden(c);
  await speichern(c, { ...z, enabled });
  return getAccessSettings(c);
}

/** Neues Token; der Klartext steht nur in dieser Antwort */
export async function createAccessToken(c: Ctx, input: { name: string; scopes: TokenScope[] }) {
  const name = input.name.trim();
  if (!name) throw new ServiceError(400, "Name fehlt");
  const scopes = TOKEN_SCOPES.filter((s) => input.scopes.includes(s));
  if (scopes.length === 0) throw new ServiceError(400, "Mindestens ein Recht wählen");
  const token = `${TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
  const eintrag: Token = {
    id: crypto.randomUUID(),
    name,
    prefix: token.slice(0, TOKEN_PREFIX.length + 4),
    hash: hash(token),
    scopes,
    createdAt: c.iso(),
    lastUsedAt: null,
    revokedAt: null,
  };
  const z = await laden(c);
  await speichern(c, { ...z, tokens: [...z.tokens, eintrag] });
  return { token, ...tokenView(eintrag) };
}

export async function revokeAccessToken(c: Ctx, id: string) {
  const z = await laden(c);
  const t = z.tokens.find((x) => x.id === id);
  if (!t) throw new ServiceError(404, "Token nicht gefunden");
  t.revokedAt ??= c.iso();
  await speichern(c, z);
}

/**
 * Prüft ein Token aus „Authorization: Bearer …“. Null, wenn der Zugang aus ist, das Token unbekannt oder widerrufen.
 * Vergleicht die Hashes in konstanter Zeit.
 */
export async function authenticate(
  c: Ctx,
  authorization: string | undefined,
): Promise<Access | null> {
  const token = authorization?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token?.startsWith(TOKEN_PREFIX)) return null;
  const z = await laden(c);
  if (!z.enabled) return null;
  const gesucht = Buffer.from(hash(token), "hex");
  const t = z.tokens.find(
    (x) => !x.revokedAt && timingSafeEqual(Buffer.from(x.hash, "hex"), gesucht),
  );
  return t ? { tokenId: t.id, name: t.name, scopes: t.scopes } : null;
}

/** Ein Aufruf ins Protokoll; vorne die neuesten */
export async function recordCall(c: Ctx, access: Access, was: string, ok: boolean, ms: number) {
  const z = await laden(c);
  const t = z.tokens.find((x) => x.id === access.tokenId);
  if (t) t.lastUsedAt = c.iso();
  const call: Aufruf = { at: c.iso(), tokenId: access.tokenId, was, ok, ms: Math.round(ms) };
  await speichern(c, { ...z, calls: [call, ...z.calls].slice(0, PROTOKOLL) });
}
