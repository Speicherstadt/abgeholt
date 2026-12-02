/**
 * `abgeholt install` und `abgeholt uninstall` für die App als eine Datei: kopiert sie an einen festen Ort, richtet den
 * Start beim Anmelden ein und einen Eintrag im Startmenü, der die Oberfläche öffnet. Daten bleiben beim Entfernen
 * liegen. Linux: systemd-Benutzerdienst (sonst ~/.config/autostart); Windows: Run-Schlüssel der Registry;
 * macOS: LaunchAgent.
 */
import { spawn, spawnSync } from "node:child_process";
import { chmod, copyFile, mkdir, realpath, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { holeEingebettet } from "./eingebettet.ts";
import { fensterKlasse } from "./fenster.ts";
import { oeffnenBefehl } from "./oeffnen.ts";
import { appDatenordner } from "./pfade.ts";

const ADRESSE = "http://localhost:4317";

interface Ziel {
  datei: string;
  autostart: string;
  startmenue: string | null;
}

export function installationsZiel(
  platform = process.platform,
  env = process.env,
  home = homedir(),
): Ziel {
  if (platform === "win32") {
    const programme = join(
      env.LOCALAPPDATA ?? join(home, "AppData", "Local"),
      "Programs",
      "Abgeholt",
    );
    return {
      datei: join(programme, "abgeholt.exe"),
      autostart: "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
      startmenue: join(
        env.APPDATA ?? join(home, "AppData", "Roaming"),
        "Microsoft",
        "Windows",
        "Start Menu",
        "Programs",
        "Abgeholt.lnk",
      ),
    };
  }
  if (platform === "darwin") {
    return {
      datei: join(home, ".local", "bin", "abgeholt"),
      autostart: join(home, "Library", "LaunchAgents", "org.speicherstadt.abgeholt.plist"),
      startmenue: null,
    };
  }
  const config = env.XDG_CONFIG_HOME || join(home, ".config");
  const daten = env.XDG_DATA_HOME || join(home, ".local", "share");
  return {
    datei: join(home, ".local", "bin", "abgeholt"),
    autostart: join(config, "systemd", "user", "abgeholt.service"),
    startmenue: join(daten, "applications", "abgeholt.desktop"),
  };
}

const laeuft = (befehl: string, argumente: string[]) =>
  spawnSync(befehl, argumente, { stdio: "ignore", windowsHide: true }).status === 0;

export function systemdUnit(datei: string) {
  return `[Unit]
Description=Abgeholt: Rechnungen aus Online-Portalen
After=network-online.target

[Service]
ExecStart="${datei}" --hintergrund
Restart=on-failure

[Install]
WantedBy=default.target
`;
}

export function launchAgent(datei: string) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>org.speicherstadt.abgeholt</string>
  <key>ProgramArguments</key><array><string>${datei}</string><string>--hintergrund</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
</dict></plist>
`;
}

/** Startmenü unter Linux: öffnet die Oberfläche als Fenster; StartupWMClass ordnet das Fenster dem Eintrag zu */
export function desktopEintrag(datei: string, symbol: string, klasse = fensterKlasse()) {
  return `[Desktop Entry]
Type=Application
Name=Abgeholt
Comment=Rechnungen aus Online-Portalen
Exec="${datei}" oeffnen
Icon=${symbol}
StartupWMClass=${klasse}
Categories=Office;Finance;
`;
}

/** Derselbe Ort, auch über einen Symlink (Fedora Atomic: /home → /var/home) */
async function gleicheDatei(a: string, b: string) {
  const echt = (p: string) => realpath(p).catch(() => resolve(p));
  return (await echt(a)) === (await echt(b));
}

/**
 * Legt die App an ihren Ort, auch über eine laufende ältere Version (Update): neben das Ziel kopieren und umbenennen.
 * Linux und macOS ersetzen so auch eine Datei, die gerade läuft; copyFile darüber scheitert unter Linux mit
 * „text file busy“. Unter Windows beendet installieren() die laufende Version vorher. false: schon an seinem Ort.
 */
export async function dateiErsetzen(quelle: string, ziel: string): Promise<boolean> {
  if (await gleicheDatei(quelle, ziel)) return false;
  await mkdir(dirname(ziel), { recursive: true });
  const neu = `${ziel}.neu`;
  await copyFile(quelle, neu);
  await chmod(neu, 0o755).catch(() => {});
  await rename(neu, ziel);
  return true;
}

export async function installieren() {
  const ziel = installationsZiel();
  // Eine laufende ältere Version unter Windows erst beenden: Dort lässt sich eine laufende .exe nicht ersetzen
  if (process.platform === "win32" && !(await gleicheDatei(process.execPath, ziel.datei))) {
    laeuft("taskkill", ["/im", "abgeholt.exe", "/f"]);
    await Bun.sleep(1000);
  }
  await dateiErsetzen(process.execPath, ziel.datei);

  if (process.platform === "win32") {
    laeuft("reg", [
      "add",
      ziel.autostart,
      "/v",
      "Abgeholt",
      "/t",
      "REG_SZ",
      "/d",
      `"${ziel.datei}" --hintergrund`,
      "/f",
    ]);
    if (ziel.startmenue) verknuepfungWindows(ziel.startmenue, ziel.datei);
    laeuft("cmd", ["/c", "start", "", "/b", ziel.datei, "--hintergrund"]);
  } else if (process.platform === "darwin") {
    await mkdir(dirname(ziel.autostart), { recursive: true });
    await writeFile(ziel.autostart, launchAgent(ziel.datei));
    // Neu laden, damit nach einem Update die neue Version läuft
    laeuft("launchctl", ["unload", ziel.autostart]);
    laeuft("launchctl", ["load", "-w", ziel.autostart]);
  } else {
    await mkdir(dirname(ziel.autostart), { recursive: true });
    await writeFile(ziel.autostart, systemdUnit(ziel.datei));
    if (
      !(
        laeuft("systemctl", ["--user", "daemon-reload"]) &&
        laeuft("systemctl", ["--user", "enable", "abgeholt"]) &&
        // restart statt start: Nach einem Update läuft sonst die alte Version weiter
        laeuft("systemctl", ["--user", "restart", "abgeholt"])
      )
    ) {
      // Ohne systemd: Autostart der Desktop-Umgebung
      const autostart = join(
        dirname(dirname(dirname(ziel.autostart))),
        "autostart",
        "abgeholt.desktop",
      );
      await mkdir(dirname(autostart), { recursive: true });
      await writeFile(
        autostart,
        `[Desktop Entry]\nType=Application\nName=Abgeholt\nExec="${ziel.datei}" --hintergrund\n`,
      );
      spawn(ziel.datei, ["--hintergrund"], { detached: true, stdio: "ignore" }).unref();
    }
    if (ziel.startmenue) {
      await mkdir(dirname(ziel.startmenue), { recursive: true });
      await writeFile(ziel.startmenue, desktopEintrag(ziel.datei, await symbolAblegen()));
    }
  }
  console.log(`Abgeholt ist installiert (${ziel.datei}) und startet ab jetzt beim Anmelden.`);
  console.log(
    `Oberfläche: ${ADRESSE} – als eigenes Fenster oder im Browser, einstellbar unter Einstellungen.`,
  );
  // Die Oberfläche öffnen: wartet, bis der eben gestartete Dienst antwortet, ohne selbst eine Instanz zu starten
  await oeffnenBefehl(process.env.ABGEHOLT_DATA ?? appDatenordner(), { selbstStarten: false });
}

export async function deinstallieren() {
  const ziel = installationsZiel();
  if (process.platform === "win32") {
    laeuft("reg", ["delete", ziel.autostart, "/v", "Abgeholt", "/f"]);
    laeuft("taskkill", ["/im", "abgeholt.exe", "/f"]);
  } else if (process.platform === "darwin") {
    laeuft("launchctl", ["unload", "-w", ziel.autostart]);
  } else {
    laeuft("systemctl", ["--user", "disable", "--now", "abgeholt"]);
    const autostart = join(
      dirname(dirname(dirname(ziel.autostart))),
      "autostart",
      "abgeholt.desktop",
    );
    await rm(autostart, { force: true });
    await rm(symbolDatei(), { force: true });
  }
  // Ältere Versionen legten unter Windows eine .url statt der .lnk ab
  const alt = ziel.startmenue?.endsWith(".lnk") ? ziel.startmenue.replace(/\.lnk$/, ".url") : null;
  for (const datei of [ziel.autostart, ziel.startmenue, alt])
    if (datei && !datei.startsWith("HKCU")) await rm(datei, { force: true });
  if (!(await gleicheDatei(process.execPath, ziel.datei))) await rm(ziel.datei, { force: true });
  console.log(
    "Abgeholt ist entfernt. Deine Daten (Rechnungen, Konten) liegen weiter im Datenordner.",
  );
}

const symbolDatei = () =>
  join(
    process.env.XDG_DATA_HOME || join(homedir(), ".local", "share"),
    "icons",
    "hicolor",
    "512x512",
    "apps",
    "abgeholt.png",
  );

/** Symbol für Startmenü und Taskleiste unter Linux, aus der eingebetteten Oberfläche; sonst ein allgemeines */
async function symbolAblegen(): Promise<string> {
  const icon = holeEingebettet()?.ui["/icon-512.png"];
  if (!icon) return "mail-attachment";
  const ziel = symbolDatei();
  await mkdir(dirname(ziel), { recursive: true });
  await Bun.write(ziel, Bun.file(icon));
  return ziel;
}

/** Verknüpfung im Startmenü von Windows: startet `abgeholt oeffnen` */
function verknuepfungWindows(lnk: string, datei: string) {
  const zitiert = (t: string) => t.replaceAll("'", "''");
  laeuft("powershell", [
    "-NoProfile",
    "-Command",
    `$s=(New-Object -ComObject WScript.Shell).CreateShortcut('${zitiert(lnk)}'); $s.TargetPath='${zitiert(datei)}'; $s.Arguments='oeffnen'; $s.IconLocation='${zitiert(datei)}'; $s.Description='Abgeholt'; $s.Save()`,
  ]);
}
