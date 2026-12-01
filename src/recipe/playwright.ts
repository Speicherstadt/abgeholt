/**
 * Lädt Playwright erst, wenn es gebraucht wird. Aus dem Repo kommt es aus node_modules. In der App als eine Datei ist
 * es nicht mitgebündelt: Playwright liest zur Laufzeit eigene Dateien (package.json, browsers.json) relativ zu seinem
 * Ordner, und den setzt das Bündeln fest auf den Pfad des Build-Rechners. Die App entpackt Playwright deshalb in
 * ihren Datenordner (src/server/eingebettet.ts) und lädt es von dort.
 */
import type { BrowserType } from "playwright";

let ordner: string | null = null;

/** In der App: Ordner des entpackten playwright-core */
export function nutzePlaywrightAus(pfad: string) {
  ordner = pfad;
}

export function chromium(): BrowserType {
  // require statt import: so bündelt `bun build --compile` Playwright nicht mit (scripts/app.ts: --external)
  const modul = (ordner ? require(ordner) : require("playwright")) as { chromium: BrowserType };
  return modul.chromium;
}
