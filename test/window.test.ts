/**
 * Öffnen als eigenes Fenster (App-Modus) oder Tab: welcher Browser das Fenster bekommt und die Einstellung dazu.
 */
import { createServer } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.ts";
import { desktopEntry } from "../src/server/install.ts";
import { isServiceRunning, openCommand } from "../src/server/open.ts";
import { windowClass, windowCommand } from "../src/server/window.ts";
import { testDir } from "./helpers.ts";

const URL = "http://localhost:4317";

describe("windowCommand", () => {
  it("nimmt einen installierten Chromium-Browser mit eigenem Profil im Datenordner", () => {
    const command = windowCommand(
      URL,
      "/daten",
      null,
      "linux",
      (p) => p === "/usr/bin/chromium",
      () => [],
    );
    expect(command?.[0]).toBe("/usr/bin/chromium");
    expect(command?.[1]).toContain(`--app=${URL}`);
    expect(command?.[1]).toContain("--user-data-dir=/daten/window");
    expect(command?.[1]).toContain("--class=Abgeholt");
  });

  it("nimmt sonst ein Flatpak, mit Profil im Datenordner des Flatpaks", () => {
    const command = windowCommand(
      URL,
      "/daten",
      null,
      "linux",
      () => false,
      () => ["org.gnome.Calculator", "com.brave.Browser"],
    );
    expect(command?.[0]).toBe("flatpak");
    expect(command?.[1].slice(0, 2)).toEqual(["run", "com.brave.Browser"]);
    expect(command?.[1]).toContain(
      `--user-data-dir=${join(homedir(), ".var", "app", "com.brave.Browser", "data", "abgeholt-window")}`,
    );
  });

  it("nimmt den Browser für die Portale vor einem Flatpak (Flatpaks melden unter Wayland ihre eigene App-ID)", () => {
    const command = windowCommand(
      URL,
      "/daten",
      "/pw/chrome",
      "linux",
      (p) => p === "/pw/chrome",
      () => ["com.google.Chrome"],
    );
    expect(command?.[0]).toBe("/pw/chrome");
    expect(command?.[1]).toContain("--user-data-dir=/daten/window");
    // Das Chromium von Playwright ist Chrome for Testing: ohne die Leiste „nur für automatisierte Tests“
    expect(command?.[1]).toContain("--disable-infobars");
  });

  it("gibt null ohne Chromium-Browser (dann öffnet ein Tab)", () => {
    expect(
      windowCommand(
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
      windowCommand(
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

it("Startmenü-Eintrag startet `abgeholt open` und passt zur Fensterklasse", () => {
  const entry = desktopEntry("/home/a/.local/bin/abgeholt", "/icons/abgeholt.png", "Abgeholt");
  expect(entry).toContain('Exec="/home/a/.local/bin/abgeholt" open');
  expect(entry).toContain("StartupWMClass=Abgeholt");
  expect(entry).toContain("Icon=/icons/abgeholt.png");
});

it("Fensterklasse: unter Wayland die App-ID, die Chrome vergibt", () => {
  expect(windowClass({ XDG_SESSION_TYPE: "wayland" })).toBe("chrome-localhost__-Default");
  expect(windowClass({ XDG_SESSION_TYPE: "x11" })).toBe("Abgeholt");
});

describe("Einstellung Öffnen als", () => {
  let app: Awaited<ReturnType<typeof createApp>>;
  let cleanup: () => Promise<void>;
  beforeAll(async () => {
    const t = await testDir("window");
    cleanup = t.cleanup;
    app = await createApp({ dataDir: t.dir, recipesDir: "recipes", deliveryIntervalMs: 0 });
  });
  afterAll(async () => {
    await app.close();
    await cleanup();
  });
  const request = async (method: string, body?: unknown) => {
    const response = await app.app.request("http://localhost/api/v1/settings/window", {
      method,
      headers: { host: "localhost", ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, json: await response.json() };
  };

  it("ist ohne Einstellung das eigene Fenster, als Server nicht lokal", async () => {
    const { status, json } = await request("GET");
    expect(status).toBe(200);
    expect(json).toMatchObject({ open: "app", local: false });
  });

  it("speichert Tab im Browser und lehnt Unbekanntes ab", async () => {
    expect((await request("PUT", { open: "browser" })).json.open).toBe("browser");
    expect((await request("GET")).json.open).toBe("browser");
    expect((await request("PUT", { open: "kiosk" })).status).toBe(400);
  });
});

describe("openCommand", () => {
  const run = async (startIfMissing: boolean, answers: (null | object)[]) => {
    const started: string[] = [];
    const opened: string[] = [];
    await openCommand("/daten", {
      port: "4999",
      startIfMissing,
      attempts: 3,
      intervalMs: 1,
      read: async () => (answers.length > 1 ? answers.shift()! : answers[0]!) as never,
      start: () => started.push("start"),
      open: (mode) => {
        opened.push(mode);
        return "window";
      },
    });
    return { started, opened };
  };

  it("startet aus dem Startmenü selbst einen Dienst, wenn keiner antwortet", async () => {
    expect(await run(true, [null, { open: "browser" }])).toEqual({
      started: ["start"],
      opened: ["browser"],
    });
  });

  it("wartet nach install nur auf den Dienst, ohne eine eigene Instanz zu starten", async () => {
    // Sonst nimmt die Instanz aus der heruntergeladenen Datei dem Autostart den Port weg
    expect(await run(false, [null, null, { open: "app" }])).toEqual({
      started: [],
      opened: ["app"],
    });
  });
});

describe("Start ohne Befehl", () => {
  it("öffnet einen schon laufenden Dienst, statt am belegten Port abzubrechen", async () => {
    // Startmenü-Eintrag des AppImages: ein zweiter Klick, oder nach install läuft schon der Autostart
    const running = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: () => Response.json({ open: "app", browser: null }),
    });
    const tmp = await testDir("start-ohne-befehl");
    try {
      const proc = Bun.spawn(["bun", "src/server/main.ts"], {
        env: {
          ...process.env,
          ABGEHOLT_PORT: String(running.port),
          ABGEHOLT_DATA: tmp.dir,
        },
        stdout: "pipe",
        stderr: "pipe",
      });
      const exitResult = await Promise.race([proc.exited, Bun.sleep(15_000).then(() => "hängt")]);
      if (exitResult === "hängt") proc.kill();
      expect(await new Response(proc.stderr).text()).not.toContain("EADDRINUSE");
      expect(exitResult).toBe(0);
      expect(await new Response(proc.stdout).text()).toContain("läuft schon");
    } finally {
      running.stop(true);
      await tmp.cleanup();
    }
  }, 20_000);
});

describe("isServiceRunning", () => {
  it("hält nur eine Antwort von Abgeholt für einen laufenden Dienst, kein fremdes 404", async () => {
    const ours = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: () => Response.json({ open: "app" }),
    });
    const foreign = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: () => new Response("", { status: 404 }),
    });
    try {
      expect(await isServiceRunning(String(ours.port))).toBe(true);
      expect(await isServiceRunning(String(foreign.port))).toBe(false);
    } finally {
      ours.stop(true);
      foreign.stop(true);
    }
  });

  it("wartet nicht ewig auf einen Port, der annimmt, aber nie antwortet", async () => {
    const silent = createServer(() => {});
    await new Promise<void>((r) => silent.listen(0, "127.0.0.1", r));
    const port = (silent.address() as { port: number }).port;
    try {
      const result = await Promise.race([
        isServiceRunning(String(port)),
        Bun.sleep(5000).then(() => "hängt"),
      ]);
      expect(result).toBe(false);
    } finally {
      silent.close();
    }
  }, 10_000);
});
