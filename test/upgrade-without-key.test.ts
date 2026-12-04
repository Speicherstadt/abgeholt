import { rm } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.ts";
import { openDb } from "../src/server/db/index.ts";
import { settings } from "../src/server/db/schema.ts";
import { loadCipher } from "../src/server/secrets.ts";
import { testDir } from "./helpers.ts";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const fn of cleanups.splice(0)) await fn();
});

describe("Umstellung beim Start ohne secret.key", () => {
  it("startet, auch wenn alte Einstellungen nicht mehr entschlüsselbar sind", async () => {
    const t = await testDir("upgrade-without-key");
    cleanups.push(t.cleanup);
    const db = openDb(join(t.dir, "abgeholt.db"));
    const cipher = await loadCipher(t.dir);
    db.insert(settings)
      .values({
        key: "zeitplan",
        valueCiphertext: await cipher.encrypt({ aktiv: "1", uhrzeit: "06:30", zuletzt: "" }),
      })
      .run();
    db.$client.close();
    // Sicherung ohne secret.key zurückgespielt: Abgeholt legt einen neuen Schlüssel an
    await rm(join(t.dir, "secret.key"));
    const app = await createApp({ dataDir: t.dir, recipesDir: "recipes", deliveryIntervalMs: 0 });
    try {
      const r = await app.app.request("http://localhost:4317/api/v1/invoices", {
        headers: { host: "localhost:4317" },
      });
      expect(r.status).toBe(200);
    } finally {
      await app.close();
    }
  });
});
