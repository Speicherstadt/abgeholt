/**
 * Daten älterer Versionen (bis 0.2.5 mit deutschen Namen): Schlüssel und Felder in settings, Rechte der API-Tokens und
 * Ordner im Datenordner werden beim Start umgestellt, einmalig und wiederholbar, ohne dass etwas verloren geht.
 */
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.ts";
import { openDb } from "../src/server/db/index.ts";
import { settings } from "../src/server/db/schema.ts";
import { loadCipher } from "../src/server/secrets.ts";
import { moveLegacyFolders, upgradeSettings } from "../src/server/upgrade.ts";
import { testDir } from "./helpers.ts";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const fn of cleanups.splice(0)) await fn();
});

const TOKEN = "abg_altesTokenAusVersion025";
const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

/** Ein Datenordner, wie ihn Version 0.2.5 hinterlassen hat */
async function oldDataDir() {
  const t = await testDir("upgrade");
  cleanups.push(t.cleanup);
  const db = openDb(join(t.dir, "abgeholt.db"));
  const cipher = await loadCipher(t.dir);
  const put = async (key: string, value: Record<string, string>) =>
    db
      .insert(settings)
      .values({ key, valueCiphertext: await cipher.encrypt(value) })
      .run();
  await put("zugang", {
    daten: JSON.stringify({
      enabled: true,
      tokens: [
        {
          id: "t1",
          name: "Claude Code",
          prefix: TOKEN.slice(0, 8),
          hash: sha256(TOKEN),
          scopes: ["lesen", "abrufen"],
          createdAt: "2026-12-02T10:00:00.000Z",
          lastUsedAt: null,
          revokedAt: null,
        },
      ],
      calls: [
        { at: "2026-12-02T10:05:00.000Z", tokenId: "t1", was: "uebersicht", ok: true, ms: 3 },
      ],
    }),
  });
  await put("zeitplan", { aktiv: "1", uhrzeit: "06:30", zuletzt: "2026-12-03T05:30:00.000Z" });
  await put("oberflaeche", { oeffnen: "browser" });
  await put("entwicklung:probe", { state: '{"cookies":[],"origins":[]}' });
  await put("testlauf:probe", {
    hash: "abc",
    am: "2026-12-03T09:00:00.000Z",
    gefunden: "3",
    proben: "2",
  });
  await put("mail", {
    host: "imap.example.org",
    port: "993",
    user: "u",
    password: "p",
    folder: "INBOX",
  });
  db.$client.close();
  return { dir: t.dir, cipher };
}

async function storedSettings(dir: string) {
  const db = openDb(join(dir, "abgeholt.db"));
  const cipher = await loadCipher(dir);
  const rows = db.select().from(settings).all();
  const values = Object.fromEntries(
    await Promise.all(
      rows.map(async (r) => [r.key, await cipher.decrypt(r.valueCiphertext)] as const),
    ),
  );
  return { db, cipher, values };
}

describe("Umstellung gespeicherter Einstellungen", () => {
  it("stellt Schlüssel, Felder und Token-Rechte beim Start um; das Token gilt mit denselben Rechten", async () => {
    const { dir } = await oldDataDir();
    const app = await createApp({ dataDir: dir, recipesDir: "recipes", deliveryIntervalMs: 0 });
    try {
      const access = await app.service.getAccessSettings();
      expect(access.enabled).toBe(true);
      expect(access.tokens[0]).toMatchObject({ id: "t1", scopes: ["read", "fetch"] });
      expect(access.calls[0]).toMatchObject({ action: "uebersicht", tokenName: "Claude Code" });
      expect(access.calls[0]).not.toHaveProperty("was");
      expect(await app.service.authenticate(`Bearer ${TOKEN}`)).toMatchObject({
        tokenId: "t1",
        scopes: ["read", "fetch"],
      });
      const rest = await app.app.request("http://rechner.lan/api/v1/accounts", {
        headers: { host: "rechner.lan", authorization: `Bearer ${TOKEN}` },
      });
      expect(rest.status).toBe(200);

      expect(await app.service.getSchedule()).toEqual({
        enabled: true,
        time: "06:30",
        lastRun: "2026-12-03T05:30:00.000Z",
      });
      expect((await app.service.getWindowSettings()).open).toBe("browser");
      expect((await app.service.getMailSettings())?.host).toBe("imap.example.org");
    } finally {
      await app.close();
    }

    const { db, values } = await storedSettings(dir);
    db.$client.close();
    expect(Object.keys(values).sort()).toEqual([
      "access",
      "development:probe",
      "mail",
      "schedule",
      "testRun:probe",
      "window",
    ]);
    expect(values["development:probe"]).toEqual({ state: '{"cookies":[],"origins":[]}' });
    expect(values["testRun:probe"]).toEqual({
      hash: "abc",
      at: "2026-12-03T09:00:00.000Z",
      found: "3",
      samples: "2",
    });
    expect(values.window).toEqual({ open: "browser" });
  });

  it("ändert beim zweiten Start nichts mehr", async () => {
    const { dir } = await oldDataDir();
    const first = await storedSettings(dir);
    await upgradeSettings(first.db, first.cipher);
    const rows = first.db.select().from(settings).all();
    await upgradeSettings(first.db, first.cipher);
    expect(first.db.select().from(settings).all()).toEqual(rows);
    first.db.$client.close();
  });

  it("lässt einen schon neuen Schlüssel gelten und löscht den alten", async () => {
    const { dir } = await oldDataDir();
    const { db, cipher } = await storedSettings(dir);
    db.insert(settings)
      .values({ key: "window", valueCiphertext: await cipher.encrypt({ open: "app" }) })
      .run();
    await upgradeSettings(db, cipher);
    db.$client.close();
    const { db: reopened, values } = await storedSettings(dir);
    reopened.$client.close();
    expect(values.window).toEqual({ open: "app" });
    expect(values.oberflaeche).toBeUndefined();
  });
});

describe("Umzug alter Ordner", () => {
  it("benennt Migrationen, Playwright mit Markierung und die Fensterprofile um, einmal", async () => {
    const t = await testDir("upgrade-ordner");
    cleanups.push(t.cleanup);
    const data = join(t.dir, "daten");
    const home = join(t.dir, "home");
    const flatpak = join(home, ".var", "app", "com.brave.Browser", "data");
    const write = async (path: string, content = "x") => {
      await mkdir(join(path, ".."), { recursive: true });
      await writeFile(path, content);
    };
    await write(join(data, ".migrationen", "abc", "meta", "_journal.json"));
    await write(join(data, ".laufzeit", "playwright-core-1.0.0", ".vollstaendig"), "");
    await write(join(data, "fenster", "Default", "Preferences"), "groesse");
    await write(join(flatpak, "abgeholt-fenster", "Local State"), "flatpak");

    await moveLegacyFolders(data, home);
    await moveLegacyFolders(data, home);

    expect((await readdir(data)).sort()).toEqual([".migrations", ".runtime", "window"]);
    expect(await readdir(join(data, ".migrations", "abc", "meta"))).toEqual(["_journal.json"]);
    expect(await readdir(join(data, ".runtime", "playwright-core-1.0.0"))).toEqual([".complete"]);
    expect(await readFile(join(data, "window", "Default", "Preferences"), "utf8")).toBe("groesse");
    expect(await readdir(flatpak)).toEqual(["abgeholt-window"]);
  });

  it("räumt alte Zwischenstände und ein altes Profil neben einem neuen weg, das neue bleibt", async () => {
    // Etwa wenn das Umbenennen beim ersten Start scheiterte (Windows) und das Fenster schon ein neues Profil anlegte
    const t = await testDir("upgrade-beide");
    cleanups.push(t.cleanup);
    for (const folder of [".migrationen", ".migrations", "fenster", "window"])
      await mkdir(join(t.dir, folder, "x"), { recursive: true });
    await writeFile(join(t.dir, "window", "neu"), "neu");
    await moveLegacyFolders(t.dir, join(t.dir, "home"));
    expect((await readdir(t.dir)).sort()).toEqual([".migrations", "window"]);
    expect((await readdir(join(t.dir, "window"))).sort()).toEqual(["neu", "x"]);
  });

  it("kommt mit einem neuen, leeren Datenordner zurecht", async () => {
    const t = await testDir("upgrade-leer");
    cleanups.push(t.cleanup);
    await moveLegacyFolders(join(t.dir, "gibt-es-nicht"), join(t.dir, "home"));
    expect(await readdir(t.dir)).toEqual([]);
  });
});
