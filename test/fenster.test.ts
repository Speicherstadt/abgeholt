/**
 * Öffnen als eigenes Fenster (App-Modus) oder Tab: welcher Browser das Fenster bekommt und die Einstellung dazu.
 */
import { createServer } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.ts";
import { fensterBefehl, fensterKlasse } from "../src/server/fenster.ts";
import { desktopEintrag } from "../src/server/installieren.ts";
import { dienstLaeuft, oeffnenBefehl } from "../src/server/oeffnen.ts";
import { testDir } from "./helpers.ts";

const URL = "http://localhost:4317";

describe("fensterBefehl", () => {
  it("nimmt einen installierten Chromium-Browser mit eigenem Profil im Datenordner", () => {
    const befehl = fensterBefehl(
      URL,
      "/daten",
      null,
      "linux",
      (p) => p === "/usr/bin/chromium",
      () => [],
    );
    expect(befehl?.[0]).toBe("/usr/bin/chromium");
    expect(befehl?.[1]).toContain(`--app=${URL}`);
    expect(befehl?.[1]).toContain("--user-data-dir=/daten/fenster");
    expect(befehl?.[1]).toContain("--class=Abgeholt");
  });

  it("nimmt sonst ein Flatpak, mit Profil im Datenordner des Flatpaks", () => {
    const befehl = fensterBefehl(
      URL,
      "/daten",
      null,
      "linux",
      () => false,
      () => ["org.gnome.Calculator", "com.brave.Browser"],
    );
    expect(befehl?.[0]).toBe("flatpak");
    expect(befehl?.[1].slice(0, 2)).toEqual(["run", "com.brave.Browser"]);
    expect(befehl?.[1]).toContain(
      `--user-data-dir=${join(homedir(), ".var", "app", "com.brave.Browser", "data", "abgeholt-fenster")}`,
    );
  });

  it("nimmt den Browser für die Portale vor einem Flatpak (Flatpaks melden unter Wayland ihre eigene App-ID)", () => {
    const befehl = fensterBefehl(
      URL,
      "/daten",
      "/pw/chrome",
      "linux",
      (p) => p === "/pw/chrome",
      () => ["com.google.Chrome"],
    );
    expect(befehl?.[0]).toBe("/pw/chrome");
    expect(befehl?.[1]).toContain("--user-data-dir=/daten/fenster");
  });

  it("gibt null ohne Chromium-Browser (dann öffnet ein Tab)", () => {
    expect(
      fensterBefehl(
        URL,
        "/daten",
        null,
        "linux",
        () => false,
        () => [],
      ),
    ).toBeNull();
    // Flatpaks nur unter Linux
    expect(
      fensterBefehl(
        URL,
        "/daten",
        null,
        "darwin",
        () => false,
        () => ["com.google.Chrome"],
      ),
    ).toBeNull();
  });
});

it("Startmenü-Eintrag startet `abgeholt oeffnen` und passt zur Fensterklasse", () => {
  const eintrag = desktopEintrag("/home/a/.local/bin/abgeholt", "/icons/abgeholt.png", "Abgeholt");
  expect(eintrag).toContain('Exec="/home/a/.local/bin/abgeholt" oeffnen');
  expect(eintrag).toContain("StartupWMClass=Abgeholt");
  expect(eintrag).toContain("Icon=/icons/abgeholt.png");
});

it("Fensterklasse: unter Wayland die App-ID, die Chrome vergibt", () => {
  expect(fensterKlasse({ XDG_SESSION_TYPE: "wayland" })).toBe("chrome-localhost__-Default");
  expect(fensterKlasse({ XDG_SESSION_TYPE: "x11" })).toBe("Abgeholt");
});

describe("Einstellung Öffnen als", () => {
  let app: Awaited<ReturnType<typeof createApp>>;
  let cleanup: () => Promise<void>;
  beforeAll(async () => {
    const t = await testDir("fenster");
    cleanup = t.cleanup;
    app = await createApp({ dataDir: t.dir, recipesDir: "recipes", deliveryIntervalMs: 0 });
  });
  afterAll(async () => {
    await app.close();
    await cleanup();
  });
  const anfrage = async (method: string, body?: unknown) => {
    const response = await app.app.request("http://localhost/api/v1/settings/window", {
      method,
      headers: { host: "localhost", ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, json: await response.json() };
  };

  it("ist ohne Einstellung das eigene Fenster, als Server nicht lokal", async () => {
    const { status, json } = await anfrage("GET");
    expect(status).toBe(200);
    expect(json).toMatchObject({ oeffnen: "app", lokal: false });
  });

  it("speichert Tab im Browser und lehnt Unbekanntes ab", async () => {
    expect((await anfrage("PUT", { oeffnen: "browser" })).json.oeffnen).toBe("browser");
    expect((await anfrage("GET")).json.oeffnen).toBe("browser");
    expect((await anfrage("PUT", { oeffnen: "kiosk" })).status).toBe(400);
  });
});

describe("oeffnenBefehl", () => {
  const lauf = async (selbstStarten: boolean, antworten: (null | object)[]) => {
    const gestartet: string[] = [];
    const geoeffnet: string[] = [];
    await oeffnenBefehl("/daten", {
      port: "4999",
      selbstStarten,
      versuche: 3,
      takt: 1,
      lesen: async () => (antworten.length > 1 ? antworten.shift()! : antworten[0]!) as never,
      starten: () => gestartet.push("start"),
      oeffnen: (modus) => {
        geoeffnet.push(modus);
        return "fenster";
      },
    });
    return { gestartet, geoeffnet };
  };

  it("startet aus dem Startmenü selbst einen Dienst, wenn keiner antwortet", async () => {
    expect(await lauf(true, [null, { oeffnen: "browser" }])).toEqual({
      gestartet: ["start"],
      geoeffnet: ["browser"],
    });
  });

  it("wartet nach install nur auf den Dienst, ohne eine eigene Instanz zu starten", async () => {
    // Sonst nimmt die Instanz aus der heruntergeladenen Datei dem Autostart den Port weg
    expect(await lauf(false, [null, null, { oeffnen: "app" }])).toEqual({
      gestartet: [],
      geoeffnet: ["app"],
    });
  });
});

describe("Start ohne Befehl", () => {
  it("öffnet einen schon laufenden Dienst, statt am belegten Port abzubrechen", async () => {
    // Startmenü-Eintrag des AppImages: ein zweiter Klick, oder nach install läuft schon der Autostart
    const laufend = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: () => Response.json({ oeffnen: "app", browser: null }),
    });
    const daten = await testDir("start-ohne-befehl");
    try {
      const proc = Bun.spawn(["bun", "src/server/main.ts"], {
        env: {
          ...process.env,
          ABGEHOLT_PORT: String(laufend.port),
          ABGEHOLT_DATA: daten.dir,
        },
        stdout: "pipe",
        stderr: "pipe",
      });
      const fertig = await Promise.race([proc.exited, Bun.sleep(15_000).then(() => "hängt")]);
      if (fertig === "hängt") proc.kill();
      expect(await new Response(proc.stderr).text()).not.toContain("EADDRINUSE");
      expect(fertig).toBe(0);
      expect(await new Response(proc.stdout).text()).toContain("läuft schon");
    } finally {
      laufend.stop(true);
      await daten.cleanup();
    }
  }, 20_000);
});

describe("dienstLaeuft", () => {
  it("hält nur eine Antwort von Abgeholt für einen laufenden Dienst, kein fremdes 404", async () => {
    const abgeholt = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: () => Response.json({ oeffnen: "app" }),
    });
    const fremd = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: () => new Response("", { status: 404 }),
    });
    try {
      expect(await dienstLaeuft(String(abgeholt.port))).toBe(true);
      expect(await dienstLaeuft(String(fremd.port))).toBe(false);
    } finally {
      abgeholt.stop(true);
      fremd.stop(true);
    }
  });

  it("wartet nicht ewig auf einen Port, der annimmt, aber nie antwortet", async () => {
    const stumm = createServer(() => {});
    await new Promise<void>((r) => stumm.listen(0, "127.0.0.1", r));
    const port = (stumm.address() as { port: number }).port;
    try {
      const ergebnis = await Promise.race([
        dienstLaeuft(String(port)),
        Bun.sleep(5000).then(() => "hängt"),
      ]);
      expect(ergebnis).toBe(false);
    } finally {
      stumm.close();
    }
  }, 10_000);
});
