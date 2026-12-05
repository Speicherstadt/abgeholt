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
import { browserCandidates } from "../recipe/find-browser.ts";

export type OpenMode = "app" | "browser";

/** Chromium-Browser als Flatpak, nur fürs Fenster */
export const FLATPAKS = [
  "com.google.Chrome",
  "com.microsoft.Edge",
  "com.brave.Browser",
  "org.chromium.Chromium",
];

/** Profil des Fensters im Datenordner (Größe, Position) */
export const WINDOW_PROFILE = "window";
/** Profil des Fensters im Datenordner eines Browsers als Flatpak */
export const FLATPAK_PROFILE = "abgeholt-window";

/** Fensterklasse unter X11 (`--class`), passend zu StartupWMClass im Startmenü-Eintrag */
const WINDOW_CLASS = "Abgeholt";

/**
 * StartupWMClass für den Startmenü-Eintrag, damit die Taskleiste das Fenster Abgeholt zuordnet. Unter Wayland übergeht
 * Chrome `--class` und leitet die App-ID aus der Adresse und dem Profil ab (`chrome-localhost__-Default`).
 */
export function windowClass(env = process.env) {
  return env.XDG_SESSION_TYPE === "wayland" || env.WAYLAND_DISPLAY
    ? "chrome-localhost__-Default"
    : WINDOW_CLASS;
}

const appArgs = (url: string, profile: string) => [
  `--app=${url}`,
  `--user-data-dir=${profile}`,
  `--class=${WINDOW_CLASS}`,
  "--no-first-run",
  "--no-default-browser-check",
  "--window-size=1280,860",
  // Chrome for Testing (das Chromium von Playwright) zeigt sonst oben die Leiste „nur für automatisierte Tests“
  "--disable-infobars",
];

/**
 * Befehl für das Fenster oder null, wenn kein Chromium-Browser da ist: installiert, sonst `fallback` (ein Browser, den
 * Abgeholt schon gefunden hat, etwa das Chromium von Playwright), zuletzt als Flatpak (Linux).
 */
export function windowCommand(
  url: string,
  dataDir: string,
  fallback?: string | null,
  platform = process.platform,
  exists: (path: string) => boolean = existsSync,
  flatpaks: () => string[] = installedFlatpaks,
): [string, string[]] | null {
  const profile = join(dataDir, WINDOW_PROFILE);
  const installed = browserCandidates(platform).find(exists);
  if (installed) return [installed, appArgs(url, profile)];
  if (fallback && exists(fallback)) return [fallback, appArgs(url, profile)];
  const flatpak = platform === "linux" ? FLATPAKS.find((id) => flatpaks().includes(id)) : undefined;
  if (flatpak) {
    // Im Flatpak ist nur der eigene Datenordner beschreibbar: das Profil liegt dort
    const flatpakProfile = join(homedir(), ".var", "app", flatpak, "data", FLATPAK_PROFILE);
    return ["flatpak", ["run", flatpak, ...appArgs(url, flatpakProfile)]];
  }
  return null;
}

function installedFlatpaks(): string[] {
  const r = spawnSync("flatpak", ["list", "--app", "--columns=application"], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.split("\n").map((z) => z.trim()) : [];
}

function launch(command: string, args: string[]) {
  try {
    const child = spawn(command, args, { detached: true, stdio: "ignore", windowsHide: true });
    child.on("error", () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}

/** Öffnet die Oberfläche im Standardbrowser */
function openInBrowser(url: string) {
  if (process.platform === "win32") return launch("cmd", ["/c", "start", "", url]);
  return launch(process.platform === "darwin" ? "open" : "xdg-open", [url]);
}

/** Als Fenster, wenn so eingestellt und ein Chromium-Browser da ist, sonst als Tab */
export function openAs(mode: OpenMode, url: string, dataDir: string, fallback?: string | null) {
  const command = mode === "app" ? windowCommand(url, dataDir, fallback) : null;
  if (command && launch(...command)) return "window";
  openInBrowser(url);
  return "browser";
}
