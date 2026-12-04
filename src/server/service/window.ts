/**
 * Wie sich die Oberfläche öffnet (Startmenü, `abgeholt oeffnen`, Start von Hand): als eigenes Fenster (App-Modus) oder
 * als Tab im Browser. In settings unter „oberflaeche“. Teil von createService (../service.ts).
 */
import { eq } from "drizzle-orm";
import { settings } from "../db/schema.ts";
import { getEmbedded } from "../embedded.ts";
import type { OpenMode } from "../window.ts";
import type { Ctx } from "./context.ts";

export async function getWindowSettings(c: Ctx) {
  const row = c.db.select().from(settings).where(eq(settings.key, "oberflaeche")).get();
  const v = row ? await c.cipher.decrypt(row.valueCiphertext) : {};
  return {
    oeffnen: (v.oeffnen === "browser" ? "browser" : "app") as OpenMode,
    /** Browser, den Abgeholt gefunden hat; für das Fenster, falls kein installierter da ist */
    browser: c.options.browser?.executablePath ?? null,
    /** Läuft als App auf dem Rechner (nicht als Server): nur dann öffnet Abgeholt selbst eine Oberfläche */
    lokal: getEmbedded() !== null,
  };
}

export async function saveWindowSettings(c: Ctx, input: { oeffnen: OpenMode }) {
  const valueCiphertext = await c.cipher.encrypt({ oeffnen: input.oeffnen });
  c.db
    .insert(settings)
    .values({ key: "oberflaeche", valueCiphertext, updatedAt: c.iso() })
    .onConflictDoUpdate({ target: settings.key, set: { valueCiphertext, updatedAt: c.iso() } })
    .run();
  return getWindowSettings(c);
}
