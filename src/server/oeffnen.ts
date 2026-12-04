/**
 * `abgeholt oeffnen` (Startmenü, nach `install`): fragt den laufenden Dienst, wie sich die Oberfläche öffnen soll, und
 * öffnet sie als Fenster oder Tab. Läuft der Dienst nicht, startet es ihn im Hintergrund (nicht nach `install`) und
 * wartet kurz.
 */
import { spawn } from "node:child_process";
import { holeEingebettet } from "./eingebettet.ts";
import { type Oeffnen, oeffnenAls } from "./fenster.ts";

type Einstellung = { oeffnen: Oeffnen; browser: string | null };

export interface OeffnenOptionen {
  port?: string;
  /**
   * Antwortet kein Dienst, selbst einen starten (Startmenü). Nach `install` nicht: Dort startet der Autostart den
   * Dienst gerade, und eine eigene Instanz aus der heruntergeladenen Datei würde ihm den Port wegnehmen.
   */
  selbstStarten?: boolean;
  /** Für Tests: wie oft und in welchem Abstand nachgefragt wird, und was statt Netz, Start und Fenster passiert */
  versuche?: number;
  takt?: number;
  lesen?: () => Promise<Partial<Einstellung> | null>;
  starten?: () => void;
  oeffnen?: typeof oeffnenAls;
}

/** null: Dienst antwortet nicht; eine ältere Version ohne die Einstellung antwortet mit 404, dann gilt die Vorgabe */
const einstellungLesen = (port: string) => (): Promise<Partial<Einstellung> | null> =>
  fensterEinstellung(port)
    .then(async (r) => (r.ok ? ((await r.json()) as Einstellung) : ({} as Partial<Einstellung>)))
    .catch(() => null);

/** Mit Zeitgrenze: Ein Prozess, der den Port hält, aber nie antwortet, soll den Start nicht aufhalten */
const fensterEinstellung = (port: string) =>
  fetch(`http://127.0.0.1:${port}/api/v1/settings/window`, { signal: AbortSignal.timeout(2000) });

/** Läuft auf dem Port schon Abgeholt? Ein fremdes Programm (etwa mit 404) zählt nicht */
export const dienstLaeuft = (port: string) =>
  fensterEinstellung(port)
    .then(
      async (r) => r.ok && typeof ((await r.json()) as Partial<Einstellung>).oeffnen === "string",
    )
    .catch(() => false);

export async function oeffnenBefehl(datenordner: string, optionen: OeffnenOptionen = {}) {
  const port = optionen.port ?? process.env.ABGEHOLT_PORT ?? "4317";
  const lesen = optionen.lesen ?? einstellungLesen(port);
  const starten =
    optionen.starten ??
    (() => {
      // Aus dem Repo (bun src/server/main.ts) braucht bun das Skript, die App ist selbst ausführbar
      const skript = holeEingebettet() ? [] : [process.argv[1]!];
      spawn(process.execPath, [...skript, "--hintergrund"], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      }).unref();
    });
  let einstellung: Partial<Einstellung> | null = await lesen();
  if (!einstellung) {
    if (optionen.selbstStarten !== false) starten();
    for (let i = 0; i < (optionen.versuche ?? 40) && !einstellung; i++) {
      await Bun.sleep(optionen.takt ?? 500);
      einstellung = await lesen();
    }
  }
  return (optionen.oeffnen ?? oeffnenAls)(
    einstellung?.oeffnen ?? "app",
    `http://localhost:${port}`,
    datenordner,
    einstellung?.browser,
  );
}
