/**
 * Automatisch abrufen: einmal am Tag zur gewählten Uhrzeit alle Konten. War der Rechner um diese Zeit aus, holt
 * Abgeholt den Abruf beim nächsten Start nach. Liegt verschlüsselt in settings unter „zeitplan“. Teil von
 * createService (../service.ts).
 */
import { eq } from "drizzle-orm";
import { settings } from "../db/schema.ts";
import type { Ctx } from "./context.ts";
import { startAllRuns } from "./runs.ts";

export interface Schedule {
  aktiv: boolean;
  /** „HH:MM“, Ortszeit des Rechners */
  uhrzeit: string;
  /** Wann der letzte automatische Abruf startete (ISO) */
  zuletzt: string | null;
}

const DEFAULT_SCHEDULE: Schedule = { aktiv: false, uhrzeit: "07:00", zuletzt: null };

export async function getSchedule(c: Ctx): Promise<Schedule> {
  const row = c.db.select().from(settings).where(eq(settings.key, "zeitplan")).get();
  if (!row) return DEFAULT_SCHEDULE;
  const v = await c.cipher.decrypt(row.valueCiphertext);
  return {
    aktiv: v.aktiv === "1",
    uhrzeit: v.uhrzeit || DEFAULT_SCHEDULE.uhrzeit,
    zuletzt: v.zuletzt || null,
  };
}

async function save(c: Ctx, z: Schedule) {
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
  await save(c, { ...z, ...input });
  return getSchedule(c);
}

/** Der letzte geplante Zeitpunkt bis `now` (heute zur Uhrzeit, sonst gestern) */
export function dueSince(time: string, now: Date): Date {
  const [h = 7, m = 0] = time.split(":").map(Number);
  const today = new Date(now);
  today.setHours(h, m, 0, 0);
  if (today <= now) return today;
  today.setDate(today.getDate() - 1);
  return today;
}

/** Im Takt aufgerufen (app.ts): startet „Alle abrufen“, wenn der geplante Zeitpunkt seit dem letzten Mal vorbei ist */
export async function runScheduleIfDue(c: Ctx): Promise<boolean> {
  const z = await getSchedule(c);
  if (!z.aktiv || c.state.batch) return false;
  const due = dueSince(z.uhrzeit, c.now());
  if (z.zuletzt && new Date(z.zuletzt) >= due) return false;
  await save(c, { ...z, zuletzt: c.iso() });
  startAllRuns(c);
  return true;
}
