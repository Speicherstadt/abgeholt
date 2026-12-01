/**
 * Welcher Browser die Portale öffnet: am liebsten ein installiertes Chrome, Edge, Brave oder Chromium (für die Portale
 * ein ganz normaler Browser), sonst das Chromium von Playwright, falls es da ist. Browser als Flatpak oder Snap lassen
 * sich nicht fernsteuern und zählen nicht.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "./playwright.ts";

export function browserKandidaten(platform = process.platform, env = process.env): string[] {
  if (platform === "win32") {
    const orte = [env.PROGRAMFILES, env["PROGRAMFILES(X86)"], env.LOCALAPPDATA].filter(
      Boolean,
    ) as string[];
    return orte.flatMap((ort) => [
      join(ort, "Google", "Chrome", "Application", "chrome.exe"),
      join(ort, "Microsoft", "Edge", "Application", "msedge.exe"),
      join(ort, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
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

/** Pfad des Browsers oder null; `vorgabe` (ABGEHOLT_BROWSER) gewinnt immer */
export function findeBrowser(vorgabe?: string): string | null {
  if (vorgabe) return vorgabe;
  const installiert = browserKandidaten().find((pfad) => existsSync(pfad));
  if (installiert) return installiert;
  const playwright = chromium().executablePath();
  return existsSync(playwright) ? playwright : null;
}
