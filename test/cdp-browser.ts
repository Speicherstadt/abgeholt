/** Headless-Chromium mit Remote-Debugging für Tests, die sich wie an ein laufendes Browserprofil per CDP hängen. */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { testDir, until } from "./helpers.ts";

/**
 * Den Port wählt Chromium selbst (0) und nennt ihn in DevToolsActivePort im Profilordner. Ein vorab gewürfelter Port
 * kann belegt sein, etwa als lokales Ende einer anderen Verbindung: dann lauscht dort niemand („bind() failed“,
 * ECONNREFUSED). Persistenter Kontext, weil nur so der Profilordner bekannt ist.
 */
export async function launchCdpBrowser(name: string) {
  const profileDir = await testDir(name);
  const profile = await chromium.launchPersistentContext(profileDir.dir, {
    args: ["--remote-debugging-port=0"],
  });
  const port = await until(
    () =>
      readFile(join(profileDir.dir, "DevToolsActivePort"), "utf8").then(
        (text) => text.split("\n")[0],
        () => "",
      ),
    Boolean,
  );
  return {
    profile,
    endpoint: `http://127.0.0.1:${port}`,
    close: async () => {
      await profile.close();
      await profileDir.cleanup();
    },
  };
}
