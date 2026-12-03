/**
 * Die Oberfläche als eigenes Fenster (App-Modus von Chromium: `--app=URL`, ohne Adressleiste und Tabs, eigener Eintrag
 * in der Taskleiste) oder als Tab im Standardbrowser, je nach Einstellung. Fürs Fenster reicht jeder Chromium-Browser,
 * auch als Flatpak (anders als für die Portale braucht es keine Fernsteuerung); ein Flatpak aber zuletzt, weil es sich
 * unter Wayland mit seiner eigenen App-ID meldet (`com.google.Chrome`) und die Taskleiste dann dessen Symbol zeigt. Ein eigenes Profil im Datenordner hält
 * Größe und Position und mischt sich nicht mit dem Browser des Nutzers.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { browserKandidaten } from "../recipe/browser-finden.ts";

export type Oeffnen = "app" | "browser";

/** Chromium-Browser als Flatpak, nur fürs Fenster */
const FLATPAKS = [
  "com.google.Chrome",
  "com.microsoft.Edge",
  "com.brave.Browser",
  "org.chromium.Chromium",
];

/** Fensterklasse unter X11 (`--class`), passend zu StartupWMClass im Startmenü-Eintrag */
const FENSTERKLASSE = "Abgeholt";

/**
 * StartupWMClass für den Startmenü-Eintrag, damit die Taskleiste das Fenster Abgeholt zuordnet. Unter Wayland übergeht
 * Chrome `--class` und leitet die App-ID aus der Adresse und dem Profil ab (`chrome-localhost__-Default`).
 */
export function fensterKlasse(env = process.env) {
  return env.XDG_SESSION_TYPE === "wayland" || env.WAYLAND_DISPLAY
    ? "chrome-localhost__-Default"
    : FENSTERKLASSE;
}

const argumente = (url: string, profil: string) => [
  `--app=${url}`,
  `--user-data-dir=${profil}`,
  `--class=${FENSTERKLASSE}`,
  "--no-first-run",
  "--no-default-browser-check",
  "--window-size=1280,860",
];

/**
 * Befehl für das Fenster oder null, wenn kein Chromium-Browser da ist: installiert, sonst `zusatz` (ein Browser, den
 * Abgeholt schon gefunden hat, etwa das Chromium von Playwright), zuletzt als Flatpak (Linux).
 */
export function fensterBefehl(
  url: string,
  datenordner: string,
  zusatz?: string | null,
  platform = process.platform,
  istDa: (pfad: string) => boolean = existsSync,
  flatpaks: () => string[] = installierteFlatpaks,
): [string, string[]] | null {
  const profil = join(datenordner, "fenster");
  const installiert = browserKandidaten(platform).find(istDa);
  if (installiert) return [installiert, argumente(url, profil)];
  if (zusatz && istDa(zusatz)) return [zusatz, argumente(url, profil)];
  const flatpak = platform === "linux" ? FLATPAKS.find((id) => flatpaks().includes(id)) : undefined;
  if (flatpak) {
    // Im Flatpak ist nur der eigene Datenordner beschreibbar: das Profil liegt dort
    const imFlatpak = join(homedir(), ".var", "app", flatpak, "data", "abgeholt-fenster");
    return ["flatpak", ["run", flatpak, ...argumente(url, imFlatpak)]];
  }
  return null;
}

function installierteFlatpaks(): string[] {
  const r = spawnSync("flatpak", ["list", "--app", "--columns=application"], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.split("\n").map((z) => z.trim()) : [];
}

function starten(befehl: string, args: string[]) {
  try {
    const kind = spawn(befehl, args, { detached: true, stdio: "ignore", windowsHide: true });
    kind.on("error", () => {});
    kind.unref();
    return true;
  } catch {
    return false;
  }
}

/** Öffnet die Oberfläche im Standardbrowser */
function imBrowser(url: string) {
  if (process.platform === "win32") return starten("cmd", ["/c", "start", "", url]);
  return starten(process.platform === "darwin" ? "open" : "xdg-open", [url]);
}

/** Als Fenster, wenn so eingestellt und ein Chromium-Browser da ist, sonst als Tab */
export function oeffnenAls(
  modus: Oeffnen,
  url: string,
  datenordner: string,
  zusatz?: string | null,
) {
  const befehl = modus === "app" ? fensterBefehl(url, datenordner, zusatz) : null;
  if (befehl && starten(...befehl)) return "fenster";
  imBrowser(url);
  return "browser";
}
