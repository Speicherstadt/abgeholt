/**
 * Gespeichertes Postfach für Einmalcodes, ein verschlüsselter Eintrag in den Einstellungen (cipher). Bei einem mit
 * Microsoft verbundenen Konto stehen Refresh-Token und Access-Token darin statt eines Passworts (#85). Lesen und
 * Schreiben für service/mail.ts, service/microsoft.ts und service/smtp.ts; nichts davon geht unverändert nach außen.
 */
import { eq } from "drizzle-orm";
import { settings } from "../db/schema.ts";
import type { Ctx } from "./context.ts";

const KEY = "mail";

/** Anmeldung eines mit Microsoft verbundenen Kontos */
export interface MicrosoftLogin {
  /** Eigene Client-ID; leer heißt die mitgelieferte (MICROSOFT_CLIENT_ID) */
  clientId: string;
  tenant: string;
  refreshToken: string;
  accessToken: string;
  /** Ablauf des Access-Tokens (ISO) */
  accessExpires: string;
  /** Microsoft hat den Refresh-Token abgelehnt: neu verbinden */
  needsReconnect: boolean;
}

export interface StoredMail {
  host: string;
  port: number;
  user: string;
  /** Leer bei einem Microsoft-Konto */
  password: string;
  folder: string;
  microsoft?: MicrosoftLogin;
}

export async function loadMailSettings(c: Ctx): Promise<StoredMail | null> {
  const row = c.db.select().from(settings).where(eq(settings.key, KEY)).get();
  if (!row) return null;
  const v = await c.cipher.decrypt(row.valueCiphertext);
  const mail: StoredMail = {
    host: v.host ?? "",
    port: Number(v.port),
    user: v.user ?? "",
    password: v.password ?? "",
    folder: v.folder || "INBOX",
  };
  if (v.auth !== "microsoft") return mail;
  return {
    ...mail,
    microsoft: {
      clientId: v.clientId ?? "",
      tenant: v.tenant ?? "",
      refreshToken: v.refreshToken ?? "",
      accessToken: v.accessToken ?? "",
      accessExpires: v.accessExpires ?? "",
      needsReconnect: v.needsReconnect === "1",
    },
  };
}

/** Speichert das Postfach; ohne `microsoft` nur Server, Benutzer, Passwort und Ordner (alte Tokens fallen weg) */
export async function writeMailSettings(c: Ctx, mail: StoredMail) {
  const base = {
    host: mail.host.trim(),
    port: String(mail.port),
    user: mail.user.trim(),
    folder: mail.folder.trim() || "INBOX",
  };
  const ms = mail.microsoft;
  const value = ms
    ? {
        ...base,
        auth: "microsoft",
        clientId: ms.clientId,
        tenant: ms.tenant,
        refreshToken: ms.refreshToken,
        accessToken: ms.accessToken,
        accessExpires: ms.accessExpires,
        needsReconnect: ms.needsReconnect ? "1" : "",
      }
    : { ...base, password: mail.password };
  const valueCiphertext = await c.cipher.encrypt(value);
  c.db
    .insert(settings)
    .values({ key: KEY, valueCiphertext, updatedAt: c.iso() })
    .onConflictDoUpdate({ target: settings.key, set: { valueCiphertext, updatedAt: c.iso() } })
    .run();
}

export function deleteStoredMail(c: Ctx) {
  c.db.delete(settings).where(eq(settings.key, KEY)).run();
}
