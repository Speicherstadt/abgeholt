import { execFileSync, spawn } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const script = join(import.meta.dirname, "browser-profile.sh");

// Vivaldi, weil es auf Entwicklerrechnern selten ist: eine echte App unter /Applications ginge dem
// Ersatz im PATH vor und würde gestartet
const realVivaldi = existsSync("/Applications/Vivaldi.app");

let root: string;
let bin: string;

/** Legt ein Ersatzprogramm in den PATH des Skripts. */
function fake(name: string, body: string) {
  rmSync(join(bin, name), { force: true });
  writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`);
  chmodSync(join(bin, name), 0o755);
}

/** Startet das Skript in eigener Prozessgruppe, wie ein Terminal einen Befehl. */
function start(browser = "vivaldi") {
  const child = spawn(
    "/bin/sh",
    [script, "start", "--browser", browser, "--port", "9231", "--name", "test"],
    {
      env: { PATH: bin, HOME: join(root, "home"), ROOT: root },
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));
  return new Promise<{ code: number | null; output: string; group: number }>((resolve) =>
    child.on("exit", (code) =>
      setTimeout(() => resolve({ code, output, group: child.pid as number }), 100),
    ),
  );
}

const read = (file: string) => readFileSync(join(root, file), "utf8").trim();

function running(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

// Ein Browser, der seinen Port „öffnet“ (Marke für das Ersatz-curl) und weiterläuft
const workingBrowser =
  'echo $$ >"$ROOT/pid"; echo "$*" >"$ROOT/args"; : >"$ROOT/open"; exec sleep 30';

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "browser-profile-"));
  bin = join(root, "bin");
  mkdirSync(bin);
  // Nur diese Werkzeuge, damit setsid je Test da ist oder fehlt wie auf macOS
  for (const tool of ["cut", "dirname", "grep", "mkdir", "perl", "sleep", "tail"]) {
    symlinkSync(
      execFileSync("/bin/sh", ["-c", `command -v ${tool}`], { encoding: "utf8" }).trim(),
      join(bin, tool),
    );
  }
  fake("curl", '[ -e "$ROOT/open" ]');
});

afterEach(() => {
  if (existsSync(join(root, "pid")) && running(Number(read("pid"))))
    process.kill(Number(read("pid")), "SIGKILL");
  rmSync(root, { recursive: true, force: true });
});

describe.skipIf(realVivaldi)("browser-profile.sh start", () => {
  it("startet ohne setsid, und der Browser überlebt das Ende der Terminal-Gruppe", async () => {
    fake("vivaldi", workingBrowser);
    const { code, output, group } = await start();
    expect(output).toContain("CDP: http://127.0.0.1:9231");
    expect(code).toBe(0);
    // Wie beim Schließen des Terminals; ist die Gruppe schon leer, meldet kill das
    try {
      process.kill(-group, "SIGHUP");
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(running(Number(read("pid")))).toBe(true);
  });

  it("startet mit setsid wie bisher, nativ", async () => {
    fake("setsid", 'echo "$*" >"$ROOT/setsid"; exec "$@"');
    fake("vivaldi", workingBrowser);
    expect((await start()).code).toBe(0);
    expect(read("setsid")).toContain(
      `${join(bin, "vivaldi")} --remote-debugging-address=127.0.0.1`,
    );
    expect(read("args")).toContain("--remote-debugging-port=9231");
  });

  it("startet mit setsid wie bisher, als Flatpak", async () => {
    fake("setsid", 'exec "$@"');
    fake("flatpak", `[ "$1" = info ] && exit 0\n${workingBrowser}`);
    expect((await start()).code).toBe(0);
    expect(read("args")).toMatch(
      /^run --branch=stable com\.vivaldi\.Vivaldi --remote-debugging-address=127\.0\.0\.1 /,
    );
  });

  it("nennt die Fehlermeldung eines Browsers, der abbricht", async () => {
    fake("vivaldi", 'echo "error while loading shared libraries: libnss3.so" >&2; exit 127');
    const { code, output } = await start();
    expect(code).toBe(1);
    expect(output).toContain("Exit-Code 127");
    expect(output).toContain("libnss3.so");
  });

  it("nennt den fehlenden Befehl", async () => {
    rmSync(join(bin, "perl"));
    fake("vivaldi", workingBrowser);
    const { code, output } = await start();
    expect(code).toBe(1);
    expect(output).toMatch(/perl.*not found/);
  });

  it("zeigt die Ausgabe auch, wenn der Browser ohne Fehler endet und der Port zu bleibt", async () => {
    rmSync(join(bin, "sleep"));
    fake("sleep", "exit 0"); // sonst 20 s Wartezeit
    fake("vivaldi", 'echo "Opening in existing browser session."');
    const { code, output } = await start();
    expect(code).toBe(1);
    expect(output).toContain("nicht geöffnet");
    expect(output).toContain("Opening in existing browser session.");
  });
});
