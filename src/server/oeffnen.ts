/**
 * `abgeholt oeffnen` (Startmenü, nach `install`): fragt den laufenden Dienst, wie sich die Oberfläche öffnen soll, und
 * öffnet sie als Fenster oder Tab. Läuft der Dienst nicht, startet es ihn im Hintergrund und wartet kurz.
 */
import { spawn } from "node:child_process";
import { holeEingebettet } from "./eingebettet.ts";
import { type Oeffnen, oeffnenAls } from "./fenster.ts";

type Einstellung = { oeffnen: Oeffnen; browser: string | null };

export async function oeffnenBefehl(
  datenordner: string,
  port = process.env.ABGEHOLT_PORT ?? "4317",
) {
  // null: Dienst antwortet nicht; eine ältere Version ohne die Einstellung antwortet mit 404, dann gilt die Vorgabe
  const lesen = () =>
    fetch(`http://127.0.0.1:${port}/api/v1/settings/window`)
      .then(async (r) => (r.ok ? ((await r.json()) as Einstellung) : {}))
      .catch(() => null);
  let einstellung: Partial<Einstellung> | null = await lesen();
  if (!einstellung) {
    // Aus dem Repo (bun src/server/main.ts) braucht bun das Skript, die App ist selbst ausführbar
    const skript = holeEingebettet() ? [] : [process.argv[1]!];
    spawn(process.execPath, [...skript, "--hintergrund"], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    }).unref();
    for (let i = 0; i < 40 && !einstellung; i++) {
      await Bun.sleep(500);
      einstellung = await lesen();
    }
  }
  return oeffnenAls(
    einstellung?.oeffnen ?? "app",
    `http://localhost:${port}`,
    datenordner,
    einstellung?.browser,
  );
}
