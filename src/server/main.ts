/**
 * Start: bun src/server/main.ts (aus dem Repo) oder die App als eine Datei (scripts/app.ts): `abgeholt`,
 * `abgeholt oeffnen` (Oberfläche als Fenster oder Tab, startet bei Bedarf den Dienst), `abgeholt install`,
 * `abgeholt uninstall`, `abgeholt --version`.
 *
 * ABGEHOLT_DATA (Vorgabe: ./data im Repo, in der App der Datenordner des Systems), ABGEHOLT_RECIPES (./recipes),
 * ABGEHOLT_PORT (4317), ABGEHOLT_HOST (127.0.0.1 – nur lokal),
 * ABGEHOLT_BROWSER (Pfad zu Chrome, Edge, Brave; Vorgabe: ein installierter, sonst Chromium von Playwright),
 * ABGEHOLT_HEADFUL=1 (Abrufe mit Fenster, zur Fehlersuche),
 * ABGEHOLT_CDP (nur zum Entwickeln: laufender Browser mit Remote-Debugging, z. B. http://127.0.0.1:9223).
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { findBrowser } from "../recipe/find-browser.ts";
import { recipesFromModules } from "../recipe/loader.ts";
import { setPlaywrightFolder } from "../recipe/playwright.ts";
import { type AppConfig, createApp } from "./app.ts";
import { holeEingebettet, migrationenEntpacken, playwrightEntpacken } from "./eingebettet.ts";
import { oeffnenAls } from "./fenster.ts";
import { deinstallieren, installieren } from "./installieren.ts";
import { melden } from "./melden.ts";
import { dienstLaeuft, oeffnenBefehl } from "./oeffnen.ts";
import { appDatenordner } from "./pfade.ts";

const eingebettet = holeEingebettet();
const befehl = process.argv[2];

if (befehl === "--version") {
  console.log(eingebettet?.version ?? "aus dem Repo");
  process.exit(0);
}
if (befehl === "oeffnen") {
  await oeffnenBefehl(process.env.ABGEHOLT_DATA ?? appDatenordner());
  process.exit(0);
}
if (befehl === "install" || befehl === "uninstall") {
  if (!eingebettet) {
    console.error("install und uninstall gibt es nur in der App als eine Datei (bun run app).");
    process.exit(2);
  }
  await (befehl === "install" ? installieren() : deinstallieren());
  process.exit(0);
}

// Ohne Befehl gestartet, während schon ein Dienst läuft (zweiter Klick auf den Startmenü-Eintrag des AppImages, nach
// install der Autostart): dessen Oberfläche öffnen, statt am belegten Port abzubrechen
const port = process.env.ABGEHOLT_PORT ?? "4317";
if (befehl === undefined && (await dienstLaeuft(port))) {
  console.log(`Abgeholt läuft schon auf http://localhost:${port}`);
  if (eingebettet)
    await oeffnenBefehl(process.env.ABGEHOLT_DATA ?? appDatenordner(), { selbstStarten: false });
  process.exit(0);
}

/** Aus dem Repo: Ordner neben dem Code; in der App: alles eingebettet, Daten im Ordner des Systems */
async function konfiguration(): Promise<AppConfig> {
  // In der App zuerst Playwright entpacken: findBrowser braucht es schon
  const appDaten = eingebettet ? (process.env.ABGEHOLT_DATA ?? appDatenordner()) : null;
  if (eingebettet && appDaten)
    setPlaywrightFolder(await playwrightEntpacken(eingebettet, appDaten));
  const browser = {
    executablePath: findBrowser(process.env.ABGEHOLT_BROWSER || undefined) ?? undefined,
    cdpEndpoint: process.env.ABGEHOLT_CDP || undefined,
    headful: process.env.ABGEHOLT_HEADFUL === "1",
  };
  if (eingebettet && appDaten) {
    const dataDir = appDaten;
    return {
      dataDir,
      recipesDir: "",
      recipes: recipesFromModules(eingebettet.rezepte),
      uiFiles: new Map(Object.entries(eingebettet.ui)),
      migrationsFolder: await migrationenEntpacken(eingebettet, dataDir),
      browser,
      notify: melden,
    };
  }
  const root = join(import.meta.dirname, "../..");
  const uiDir = join(root, "dist");
  return {
    dataDir: process.env.ABGEHOLT_DATA ?? join(root, "data"),
    recipesDir: process.env.ABGEHOLT_RECIPES ?? join(root, "recipes"),
    uiDir: existsSync(join(uiDir, "index.html")) ? uiDir : undefined,
    browser,
  };
}

const config = await konfiguration();
const { app, service, close } = await createApp(config);

const hostname = process.env.ABGEHOLT_HOST ?? "127.0.0.1";
const server = Bun.serve({
  hostname,
  port: Number(port),
  fetch: app.fetch,
  // Ein Abruf über den Browser kann dauern; die UI fragt den Stand ohnehin nach
  idleTimeout: 60,
});
console.log(
  `Abgeholt läuft auf http://${hostname === "127.0.0.1" ? "localhost" : hostname}:${server.port}`,
);
console.log(
  `Daten: ${config.dataDir}; Browser: ${config.browser?.executablePath ?? "keiner gefunden"}`,
);
// Von Hand gestartet (nicht vom Autostart): gleich die Oberfläche öffnen, als Fenster oder Tab wie eingestellt
if (eingebettet && befehl !== "--hintergrund") {
  const { oeffnen } = await service.getWindowSettings();
  oeffnenAls(
    oeffnen,
    `http://localhost:${server.port}`,
    config.dataDir,
    config.browser?.executablePath,
  );
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    await server.stop();
    await close();
    process.exit(0);
  });
}
