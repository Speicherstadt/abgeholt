/**
 * Automatisch abrufen: einmal am Tag zur gewählten Uhrzeit alle Konten. War der Rechner um diese Zeit aus, holt
 * Abgeholt den Abruf beim nächsten Start nach. Liegt verschlüsselt in settings unter „zeitplan“. Teil von
 * createService (../service.ts).
 */
import { eq } from "drizzle-orm";
import { settings } from "../db/schema.ts";
import type { Ctx } from "./context.ts";
import { startAllRuns } from "./runs.ts";

export interface Zeitplan {
  aktiv: boolean;
  /** „HH:MM“, Ortszeit des Rechners */
  uhrzeit: string;
  /** Wann der letzte automatische Abruf startete (ISO) */
  zuletzt: string | null;
}

const VORGABE: Zeitplan = { aktiv: false, uhrzeit: "07:00", zuletzt: null };

export async function getSchedule(c: Ctx): Promise<Zeitplan> {
  const row = c.db.select().from(settings).where(eq(settings.key, "zeitplan")).get();
  if (!row) return VORGABE;
  const v = await c.cipher.decrypt(row.valueCiphertext);
  return {
    aktiv: v.aktiv === "1",
    uhrzeit: v.uhrzeit || VORGABE.uhrzeit,
    zuletzt: v.zuletzt || null,
  };
}

async function speichern(c: Ctx, z: Zeitplan) {
  const valueCiphertext = await c.cipher.encrypt({
    aktiv: z.aktiv ? "1" : "0",
    uhrzeit: z.uhrzeit,
    zuletzt: z.zuletzt ?? "",
  });
  c.db
    .insert(settings)
    .values({ key: "zeitplan", valueCiphertext, updatedAt: c.iso() })
    .onConflictDoUpdate({ target: settings.key, set: { valueCiphertext, updatedAt: c.iso() } })
    .run();
}

export async function saveSchedule(c: Ctx, input: { aktiv: boolean; uhrzeit: string }) {
  const z = await getSchedule(c);
  await speichern(c, { ...z, ...input });
  return getSchedule(c);
}

/** Der letzte geplante Zeitpunkt bis `jetzt` (heute zur Uhrzeit, sonst gestern) */
export function faelligSeit(uhrzeit: string, jetzt: Date): Date {
  const [h = 7, m = 0] = uhrzeit.split(":").map(Number);
  const heute = new Date(jetzt);
  heute.setHours(h, m, 0, 0);
  if (heute <= jetzt) return heute;
  heute.setDate(heute.getDate() - 1);
  return heute;
}

/** Im Takt aufgerufen (app.ts): startet „Alle abrufen“, wenn der geplante Zeitpunkt seit dem letzten Mal vorbei ist */
export async function runScheduleIfDue(c: Ctx): Promise<boolean> {
  const z = await getSchedule(c);
  if (!z.aktiv || c.state.batch) return false;
  const faellig = faelligSeit(z.uhrzeit, c.now());
  if (z.zuletzt && new Date(z.zuletzt) >= faellig) return false;
  await speichern(c, { ...z, zuletzt: c.iso() });
  startAllRuns(c);
  return true;
}
