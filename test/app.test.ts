/**
 * Abgeholt als App auf dem Rechner: Zeitplan, Desktop-Meldungen, Installationsorte, Datenordner, Browser-Erkennung
 * und die eingebettete Oberfläche (scripts/app.ts).
 */
import { chmod, copyFile, mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { browserKandidaten } from "../src/recipe/browser-finden.ts";
import { recipesFromModules } from "../src/recipe/loader.ts";
import { createApp } from "../src/server/app.ts";
import { openDb } from "../src/server/db/index.ts";
import {
  dateiErsetzen,
  installationsZiel,
  launchAgent,
  systemdUnit,
} from "../src/server/installieren.ts";
import { befehlFuerMeldung } from "../src/server/melden.ts";
import { appDatenordner } from "../src/server/pfade.ts";
import { loadCipher } from "../src/server/secrets.ts";
import { faelligSeit } from "../src/server/service/zeitplan.ts";
import { createService } from "../src/server/service.ts";
import { testDir } from "./helpers.ts";

const aufraeumen: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const fn of aufraeumen.splice(0)) await fn();
});

describe("Zeitplan „Automatisch abrufen“", () => {
  it("fällig ist der letzte geplante Zeitpunkt bis jetzt, heute oder gestern", () => {
    const morgens = new Date(2026, 11, 1, 6, 0);
    const mittags = new Date(2026, 11, 1, 12, 0);
    expect(faelligSeit("07:00", mittags)).toEqual(new Date(2026, 11, 1, 7, 0));
    expect(faelligSeit("07:00", morgens)).toEqual(new Date(2026, 10, 30, 7, 0));
  });

  it("startet einmal je Tag und holt einen verpassten Abruf nach", async () => {
    const t = await testDir("zeitplan");
    const db = openDb(join(t.dir, "abgeholt.db"));
    aufraeumen.push(async () => {
      db.$client.close();
      await t.cleanup();
    });
    let now = new Date(2026, 11, 1, 12, 0);
    const service = createService({
      db,
      dataDir: t.dir,
      recipes: new Map(),
      cipher: await loadCipher(t.dir),
      now: () => now,
    });
    expect(await service.runScheduleIfDue()).toBe(false);
    await service.saveSchedule({ aktiv: true, uhrzeit: "07:00" });
    // Heute um 7 war der Rechner aus: jetzt nachholen, danach nicht noch einmal
    expect(await service.runScheduleIfDue()).toBe(true);
    await service.idle();
    expect(await service.runScheduleIfDue()).toBe(false);
    now = new Date(2026, 11, 2, 7, 1);
    expect(await service.runScheduleIfDue()).toBe(true);
    await service.idle();
    expect((await service.getSchedule()).zuletzt).toBe(now.toISOString());
  });
});

describe("Desktop-Meldung", () => {
  it("nutzt die Bordmittel je System und maskiert Anführungszeichen", () => {
    expect(befehlFuerMeldung("Abgeholt: Amazon", "Code nötig", "linux")).toEqual([
      "notify-send",
      ["--app-name=Abgeholt", "Abgeholt: Amazon", "Code nötig"],
    ]);
    const [mac, macArgs] = befehlFuerMeldung('Ti"tel', "Text", "darwin");
    expect(mac).toBe("osascript");
    expect(macArgs[1]).toContain('with title "Ti\\"tel"');
    const [win, winArgs] = befehlFuerMeldung("Abgeholt", "Bob's Konto", "win32");
    expect(win).toBe("powershell");
    expect(winArgs.at(-1)).toContain("Bob''s Konto");
  });
});

describe("Installieren und Datenordner", () => {
  it("legt die Datei und den Autostart dorthin, wo das System sie erwartet", () => {
    const linux = installationsZiel("linux", {}, "/home/a");
    expect(linux.datei).toBe("/home/a/.local/bin/abgeholt");
    expect(linux.autostart).toBe("/home/a/.config/systemd/user/abgeholt.service");
    const windows = installationsZiel("win32", { LOCALAPPDATA: "C:\\L" }, "C:\\U");
    expect(windows.datei).toContain("abgeholt.exe");
    // Eine .lnk-Verknüpfung, denn sie startet `abgeholt oeffnen`; eine .url kennt keine Argumente
    expect(windows.startmenue).toMatch(/Abgeholt\.lnk$/);
    expect(systemdUnit("/home/a/.local/bin/abgeholt")).toContain(
      'ExecStart="/home/a/.local/bin/abgeholt" --hintergrund',
    );
    expect(launchAgent("/x/abgeholt")).toContain("<string>--hintergrund</string>");
  });

  it.skipIf(process.platform !== "linux")(
    "ersetzt beim Update auch eine laufende Datei; dieselbe Datei über einen Symlink bleibt",
    async () => {
      const t = await testDir("ersetzen");
      const ziel = join(t.dir, "bin", "abgeholt");
      await mkdir(dirname(ziel), { recursive: true });
      // Eine laufende „alte Version“: ein kopiertes sleep, das noch läuft
      await copyFile("/bin/sleep", ziel);
      await chmod(ziel, 0o755);
      const alt = Bun.spawn([ziel, "5"]);
      const neu = join(t.dir, "neu");
      await writeFile(neu, "neue Version");
      try {
        expect(await dateiErsetzen(neu, ziel)).toBe(true);
        expect(await readFile(ziel, "utf8")).toBe("neue Version");
        await symlink(dirname(ziel), join(t.dir, "verweis"));
        expect(await dateiErsetzen(join(t.dir, "verweis", "abgeholt"), ziel)).toBe(false);
        expect(await readFile(ziel, "utf8")).toBe("neue Version");
      } finally {
        alt.kill();
        await t.cleanup();
      }
    },
  );

  it("speichert die Daten im Ordner des Systems", () => {
    expect(appDatenordner({}, "linux", "/home/a")).toBe("/home/a/.local/share/abgeholt");
    expect(appDatenordner({ XDG_DATA_HOME: "/d" }, "linux", "/home/a")).toBe("/d/abgeholt");
    expect(appDatenordner({}, "darwin", "/Users/a")).toBe(
      "/Users/a/Library/Application Support/Abgeholt",
    );
  });

  it("sucht installierte Browser auf jedem System", () => {
    expect(browserKandidaten("linux")).toContain("/usr/bin/google-chrome-stable");
    expect(
      browserKandidaten("win32", { PROGRAMFILES: "C:\\P" }).some((p) => p.endsWith("msedge.exe")),
    ).toBe(true);
    expect(browserKandidaten("darwin")[0]).toContain("Google Chrome.app");
  });
});

describe("Eingebettete Rezepte und Oberfläche", () => {
  it("prüft eingebaute Rezepte wie solche aus dem Ordner", () => {
    const { recipes, errors } = recipesFromModules([
      { id: "kaputt", mod: { default: { id: "anders" } }, readme: null },
    ]);
    expect(recipes.size).toBe(0);
    expect(errors[0]?.id).toBe("kaputt");
  });

  it("liefert die Oberfläche aus den eingebetteten Dateien, unbekannte Pfade als index.html", async () => {
    const t = await testDir("eingebettet");
    await writeFile(join(t.dir, "index.html"), "<title>Abgeholt</title>");
    await writeFile(join(t.dir, "a.js"), "console.log(1)");
    const app = await createApp({
      dataDir: join(t.dir, "daten"),
      recipesDir: "",
      recipes: { recipes: new Map(), errors: [] },
      uiFiles: new Map([
        ["/index.html", join(t.dir, "index.html")],
        ["/assets/a.js", join(t.dir, "a.js")],
      ]),
      deliveryIntervalMs: 0,
    });
    aufraeumen.push(async () => {
      await app.close();
      await t.cleanup();
    });
    const holen = (pfad: string) =>
      app.app.request(`http://localhost${pfad}`, { headers: { host: "localhost" } });
    expect(await (await holen("/")).text()).toContain("Abgeholt");
    expect(await (await holen("/irgendwo")).text()).toContain("Abgeholt");
    const js = await holen("/assets/a.js");
    expect(js.headers.get("cache-control")).toContain("immutable");
    expect((await holen("/api/v1/nichts")).status).toBe(404);
  });
});
