/**
 * Start: bun src/server/main.ts
 * ABGEHOLT_DATA (Vorgabe ./data), ABGEHOLT_RECIPES (./recipes), ABGEHOLT_PORT (4317),
 * ABGEHOLT_HOST (127.0.0.1 – nur lokal; die API hat keine Anmeldung).
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createApp } from "./app.ts";

const root = join(import.meta.dirname, "../..");
const uiDir = join(root, "dist");
const { app, close } = await createApp({
  dataDir: process.env.ABGEHOLT_DATA ?? join(root, "data"),
  recipesDir: process.env.ABGEHOLT_RECIPES ?? join(root, "recipes"),
  uiDir: existsSync(join(uiDir, "index.html")) ? uiDir : undefined,
});

const hostname = process.env.ABGEHOLT_HOST ?? "127.0.0.1";
const server = Bun.serve({
  hostname,
  port: Number(process.env.ABGEHOLT_PORT ?? 4317),
  fetch: app.fetch,
  // Ein Abruf über den Browser kann dauern; die UI fragt den Stand ohnehin nach
  idleTimeout: 60,
});
console.log(
  `Abgeholt läuft auf http://${hostname === "127.0.0.1" ? "localhost" : hostname}:${server.port}`,
);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    await server.stop();
    await close();
    process.exit(0);
  });
}
