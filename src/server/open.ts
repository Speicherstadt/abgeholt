/**
 * `abgeholt oeffnen` (Startmenü, nach `install`): fragt den laufenden Dienst, wie sich die Oberfläche öffnen soll, und
 * öffnet sie als Fenster oder Tab. Läuft der Dienst nicht, startet es ihn im Hintergrund (nicht nach `install`) und
 * wartet kurz.
 */
import { spawn } from "node:child_process";
import { getEmbedded } from "./embedded.ts";
import { type OpenMode, openAs } from "./window.ts";

type WindowSetting = { oeffnen: OpenMode; browser: string | null };

export interface OpenOptions {
  port?: string;
  /**
   * Antwortet kein Dienst, selbst einen starten (Startmenü). Nach `install` nicht: Dort startet der Autostart den
   * Dienst gerade, und eine eigene Instanz aus der heruntergeladenen Datei würde ihm den Port wegnehmen.
   */
  startIfMissing?: boolean;
  /** Für Tests: wie oft und in welchem Abstand nachgefragt wird, und was statt Netz, Start und Fenster passiert */
  attempts?: number;
  intervalMs?: number;
  read?: () => Promise<Partial<WindowSetting> | null>;
  start?: () => void;
  open?: typeof openAs;
}

/** null: Dienst antwortet nicht; eine ältere Version ohne die Einstellung antwortet mit 404, dann gilt die Vorgabe */
const readSetting = (port: string) => (): Promise<Partial<WindowSetting> | null> =>
  fetchWindowSetting(port)
    .then(async (r) =>
      r.ok ? ((await r.json()) as WindowSetting) : ({} as Partial<WindowSetting>),
    )
    .catch(() => null);

/** Mit Zeitgrenze: Ein Prozess, der den Port hält, aber nie antwortet, soll den Start nicht aufhalten */
const fetchWindowSetting = (port: string) =>
  fetch(`http://127.0.0.1:${port}/api/v1/settings/window`, { signal: AbortSignal.timeout(2000) });

/** Läuft auf dem Port schon Abgeholt? Ein fremdes Programm (etwa mit 404) zählt nicht */
export const isServiceRunning = (port: string) =>
  fetchWindowSetting(port)
    .then(
      async (r) => r.ok && typeof ((await r.json()) as Partial<WindowSetting>).oeffnen === "string",
    )
    .catch(() => false);

export async function openCommand(dataDir: string, options: OpenOptions = {}) {
  const port = options.port ?? process.env.ABGEHOLT_PORT ?? "4317";
  const read = options.read ?? readSetting(port);
  const start =
    options.start ??
    (() => {
      // Aus dem Repo (bun src/server/main.ts) braucht bun das Skript, die App ist selbst ausführbar
      const script = getEmbedded() ? [] : [process.argv[1]!];
      spawn(process.execPath, [...script, "--hintergrund"], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      }).unref();
    });
  let setting: Partial<WindowSetting> | null = await read();
  if (!setting) {
    if (options.startIfMissing !== false) start();
    for (let i = 0; i < (options.attempts ?? 40) && !setting; i++) {
      await Bun.sleep(options.intervalMs ?? 500);
      setting = await read();
    }
  }
  return (options.open ?? openAs)(
    setting?.oeffnen ?? "app",
    `http://localhost:${port}`,
    dataDir,
    setting?.browser,
  );
}
