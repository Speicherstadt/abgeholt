/**
 * Welcher Browser die Portale öffnet: am liebsten ein installiertes Chrome, Edge, Brave oder Chromium (für die Portale
 * ein ganz normaler Browser), sonst das Chromium von Playwright, falls es da ist. Browser als Flatpak oder Snap lassen
 * sich nicht fernsteuern und zählen nicht.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "./playwright.ts";

export function browserCandidates(platform = process.platform, env = process.env): string[] {
  if (platform === "win32") {
    const locations = [env.PROGRAMFILES, env["PROGRAMFILES(X86)"], env.LOCALAPPDATA].filter(
      Boolean,
    ) as string[];
    return locations.flatMap((location) => [
      join(location, "Google", "Chrome", "Application", "chrome.exe"),
      join(location, "Microsoft", "Edge", "Application", "msedge.exe"),
      join(location, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
    ]);
  }
  if (platform === "darwin") {
    return [
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
      "/Applications/Chromium.app/Contents/MacOS/Chromium",
    ];
  }
  return [
    "/usr/bin/google-chrome-stable",
    "/usr/bin/google-chrome",
    "/opt/google/chrome/chrome",
    "/usr/bin/microsoft-edge",
    "/usr/bin/brave-browser",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ];
}

/** Pfad des Browsers oder null; `override` (ABGEHOLT_BROWSER) gewinnt immer */
export function findBrowser(override?: string): string | null {
  if (override) return override;
  const installed = browserCandidates().find((candidate) => existsSync(candidate));
  if (installed) return installed;
  const bundled = chromium().executablePath();
  return existsSync(bundled) ? bundled : null;
}
