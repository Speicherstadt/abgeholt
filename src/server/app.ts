/** Baut die App zusammen: Datenbank, Rezepte, Dienst, REST und – falls gebaut – die UI. */
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Hono } from "hono";
import { serveStatic } from "hono/bun";
import type { BrowserSettings } from "../recipe/browser.ts";
import { loadRecipes } from "../recipe/loader.ts";
import { createApi, localGuard } from "./api.ts";
import { openDb } from "./db/index.ts";
import { loadCipher } from "./secrets.ts";
import { createService } from "./service.ts";
import { zugangGuard } from "./zugang-guard.ts";

export interface AppConfig {
  dataDir: string;
  recipesDir: string;
  /** Gebaute UI (vite build); fehlt sie, gibt es nur die API. */
  uiDir?: string;
  allowedHosts?: string[];
  browser?: BrowserSettings;
  fetch?: typeof fetch;
  /** Takt, in dem fällige Zustellungen abgearbeitet werden; 0 schaltet ihn aus (Tests). */
  deliveryIntervalMs?: number;
}

export async function createApp(config: AppConfig) {
  const dataDir = resolve(config.dataDir);
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  const db = openDb(join(dataDir, "abgeholt.db"));
  const cipher = await loadCipher(dataDir);
  const { recipes, errors } = await loadRecipes(resolve(config.recipesDir));
  for (const e of errors) console.warn(`Rezept ${e.id} nicht geladen: ${e.message}`);
  const service = createService({
    db,
    dataDir,
    recipes,
    recipeErrors: errors,
    cipher,
    browser: config.browser,
    fetch: config.fetch,
  });

  const app = new Hono();
  // Mit Token (MCP unter /api/mcp, REST mit Bearer) prüft zugangGuard, sonst Host und Origin (localGuard)
  app.use(
    "*",
    zugangGuard(service, localGuard(config.allowedHosts ?? ["localhost", "127.0.0.1", "::1"])),
  );
  app.route("/api/v1", createApi(service));
  app.all("/api/*", (c) =>
    c.json({ error: { code: "not_found", message: "Unbekannter Pfad" } }, 404),
  );
  if (config.uiDir) {
    const root = config.uiDir;
    app.use("/*", serveStatic({ root }));
    app.get("*", serveStatic({ root, path: "index.html" }));
  }

  const interval = config.deliveryIntervalMs ?? 15_000;
  const timer =
    interval > 0 ? setInterval(() => void service.processDueDeliveries(), interval) : null;
  // Was vor einem Neustart noch fällig war, gleich nachholen
  if (timer) void service.processDueDeliveries();

  return {
    app,
    service,
    async close() {
      if (timer) clearInterval(timer);
      await service.idle();
      db.$client.close();
    },
  };
}
