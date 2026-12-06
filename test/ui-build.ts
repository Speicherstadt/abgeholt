/**
 * Baut die Oberfläche für Tests mit Chromium in einen Testordner, damit sie auch ohne `bun run build` laufen (etwa in
 * der CI, wo vor dem Build getestet wird). Grundlage ist vite.config.ts, nur gelesen, ohne das Paraglide-Plugin: Es
 * schriebe beim Bauen die von `bun run generate` erzeugten Meldungen in src/ui/paraglide/ auf virtuelle Module um,
 * und Tests ohne Vite (etwa error-codes.test.ts) fänden sie dann nicht mehr (#93). Die Oberfläche nimmt stattdessen
 * die erzeugten Meldungen, wie die übrigen Tests.
 */
import { existsSync } from "node:fs";
import { build, loadConfigFromFile, type Plugin, type PluginOption } from "vite";

/** Plugins der Konfiguration als flache Liste (Vite erlaubt verschachtelte Listen und leere Einträge) */
function flatPlugins(options: PluginOption[]): Plugin[] {
  return options.flatMap((p) =>
    Array.isArray(p) ? flatPlugins(p) : p && typeof p === "object" && "name" in p ? [p] : [],
  );
}

export async function buildUi(outDir: string) {
  if (!existsSync("src/ui/paraglide/messages.js")) {
    throw new Error("Meldungen fehlen: vorher `bun run generate`");
  }
  // Vitest setzt NODE_ENV=test, Vite baute damit wie für die Entwicklung; gebaut wird wie mit `bun run build`
  const nodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    const loaded = await loadConfigFromFile(
      { command: "build", mode: "production" },
      "vite.config.ts",
    );
    if (!loaded) throw new Error("vite.config.ts fehlt");
    const plugins = flatPlugins(loaded.config.plugins ?? []);
    await build({
      ...loaded.config,
      configFile: false,
      logLevel: "error",
      plugins: plugins.filter((p) => !p.name.includes("paraglide")),
      build: { ...loaded.config.build, outDir, emptyOutDir: true },
    });
  } finally {
    process.env.NODE_ENV = nodeEnv;
  }
}
