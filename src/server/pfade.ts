/** Wo die App als eine Datei ihre Daten ablegt: im üblichen Ordner des Betriebssystems, nicht neben der Datei. */
import { homedir } from "node:os";
import { join } from "node:path";

export function appDatenordner(env = process.env, platform = process.platform, home = homedir()) {
  if (platform === "win32")
    return join(env.LOCALAPPDATA ?? join(home, "AppData", "Local"), "Abgeholt");
  if (platform === "darwin") return join(home, "Library", "Application Support", "Abgeholt");
  return join(env.XDG_DATA_HOME || join(home, ".local", "share"), "abgeholt");
}
