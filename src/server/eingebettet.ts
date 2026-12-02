/**
 * Was in der App als eine Datei steckt (scripts/app.ts erzeugt den Einstieg): Rezepte, Oberfläche und Migrationen.
 * Aus dem Repo gestartet ist nichts eingebettet; dann liest Abgeholt recipes/, dist/ und drizzle/ vom Datenträger.
 */
import { createHash } from "node:crypto";
import { access, mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export interface Eingebettet {
  version: string;
  rezepte: { id: string; mod: { default?: unknown }; readme: string | null; quelle: string }[];
  /** Text von src/recipe/contract.ts: eigene Rezepte im Datenordner importieren ihn wie im Repo */
  vertrag: string;
  /** Pfad der Oberfläche („/index.html“, „/assets/…“) → eingebettete Datei */
  ui: Record<string, string>;
  /** Pfad unter drizzle/ („0000_….sql“, „meta/_journal.json“) → Inhalt */
  migrationen: Record<string, string>;
  /** Version von playwright-core und seine Dateien (Pfad im Paket → eingebettete Datei); siehe recipe/playwright.ts */
  playwright: { version: string; dateien: Record<string, string> };
}

let eingebettet: Eingebettet | null = null;

/** @public Vom erzeugten Einstieg .app/start.ts aufgerufen (scripts/app.ts) */
export function setzeEingebettet(e: Eingebettet) {
  eingebettet = e;
}

export function holeEingebettet(): Eingebettet | null {
  return eingebettet;
}

/**
 * Drizzle liest Migrationen aus einem Ordner: die eingebetteten in den Datenordner schreiben, je Stand ein eigener
 * Unterordner, damit eine neue Version nie mit alten Dateien migriert.
 */
export async function migrationenEntpacken(e: Eingebettet, dataDir: string): Promise<string> {
  const stand = createHash("sha256")
    .update(JSON.stringify(e.migrationen))
    .digest("hex")
    .slice(0, 12);
  const ordner = join(dataDir, ".migrationen", stand);
  for (const [pfad, inhalt] of Object.entries(e.migrationen)) {
    await mkdir(dirname(join(ordner, pfad)), { recursive: true });
    await writeFile(join(ordner, pfad), inhalt);
  }
  return ordner;
}

/**
 * Entpackt playwright-core in den Datenordner (je Version ein Ordner, nur beim ersten Start) und gibt den Ordner
 * zurück. Eine Markierungsdatei zeigt, dass alles da ist; ein abgebrochenes Entpacken wird wiederholt.
 */
export async function playwrightEntpacken(e: Eingebettet, dataDir: string): Promise<string> {
  const ordner = join(dataDir, ".laufzeit", `playwright-core-${e.playwright.version}`);
  const fertig = join(ordner, ".vollstaendig");
  const vorhanden = await access(fertig).then(
    () => true,
    () => false,
  );
  if (!vorhanden) {
    for (const [pfad, datei] of Object.entries(e.playwright.dateien)) {
      await mkdir(dirname(join(ordner, pfad)), { recursive: true });
      await Bun.write(join(ordner, pfad), Bun.file(datei));
    }
    await writeFile(fertig, "");
  }
  return ordner;
}
