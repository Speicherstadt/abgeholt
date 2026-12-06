/**
 * Prüfung #93, Runde 2: Der Prüftest der Oberfläche (smtp-mailbox-move-ui.test.ts) baut sie in beforeAll mit der
 * Vite-API. Der Bau darf die von `bun run generate` erzeugten Paraglide-Dateien in src/ui/paraglide/ nicht
 * umschreiben: Tests, die Meldungen daraus laden (auf main etwa error-codes.test.ts), laufen ohne das Vite-Plugin und
 * scheitern sonst an „virtual:paraglide/…“, je nach Reihenfolge im selben Lauf oder sicher im nächsten.
 */
import { readFile } from "node:fs/promises";
import { build } from "vite";
import { expect, it } from "vitest";
import { testDir } from "./helpers.ts";

it("der Bau der Oberfläche im Test lässt die erzeugten Paraglide-Meldungen unverändert", async () => {
  const file = "src/ui/paraglide/messages.js";
  const before = await readFile(file, "utf8");
  // Genau wie in smtp-mailbox-move-ui.test.ts, beforeAll
  const t = await testDir("paraglide-bau");
  const nodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    await build({ logLevel: "error", build: { outDir: `${t.dir}/dist`, emptyOutDir: true } });
  } finally {
    process.env.NODE_ENV = nodeEnv;
    await t.cleanup();
  }
  expect(await readFile(file, "utf8")).toBe(before);
});
