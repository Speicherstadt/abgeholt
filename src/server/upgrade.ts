/**
 * Umstellung von Daten älterer Versionen beim Start: Bis 0.2.5 hießen gespeicherte Schlüssel, Felder im Chiffrat,
 * Token-Rechte und Ordner im Datenordner deutsch. Einmalig und wiederholbar: Was schon umgestellt ist, bleibt, wie es
 * ist; ein abgebrochener Start wird beim nächsten zu Ende geführt.
 */
import { access, readdir, rename, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import type { Db } from "./db/index.ts";
import { settings } from "./db/schema.ts";
import type { Cipher } from "./secrets.ts";
import { FLATPAK_PROFILE, FLATPAKS, WINDOW_PROFILE } from "./window.ts";

type Value = Record<string, string>;

/** Alte Rechte der API-Tokens → neue */
const SCOPES: Record<string, string> = { lesen: "read", abrufen: "fetch", entwickeln: "develop" };

interface StoredAccess {
  tokens?: { scopes?: string[] }[];
  calls?: ({ was?: string } & Record<string, unknown>)[];
}

/** Zugang: Rechte der Tokens englisch, im Protokoll `action` statt `was` */
function upgradeAccessState(state: StoredAccess) {
  return {
    ...state,
    tokens: (state.tokens ?? []).map((t) => ({
      ...t,
      scopes: [...new Set((t.scopes ?? []).map((s) => SCOPES[s] ?? s))],
    })),
    calls: (state.calls ?? []).map(({ was, ...call }) =>
      was === undefined ? call : { ...call, action: was },
    ),
  };
}

/** Je alter Schlüssel (oder Anfang mit „:“) der neue und wie der entschlüsselte Wert umzurechnen ist */
const RENAMED: { from: string; to: string; convert: (v: Value) => Value }[] = [
  {
    from: "zugang",
    to: "access",
    convert: (v) => ({
      data: JSON.stringify(upgradeAccessState(JSON.parse(v.daten ?? "{}") as StoredAccess)),
    }),
  },
  {
    from: "zeitplan",
    to: "schedule",
    convert: (v) => ({ enabled: v.aktiv ?? "0", time: v.uhrzeit ?? "", lastRun: v.zuletzt ?? "" }),
  },
  { from: "oberflaeche", to: "window", convert: (v) => ({ open: v.oeffnen ?? "app" }) },
  { from: "entwicklung:", to: "development:", convert: (v) => v },
  {
    from: "testlauf:",
    to: "testRun:",
    convert: (v) => ({
      hash: v.hash ?? "",
      at: v.am ?? "",
      found: v.gefunden ?? "0",
      samples: v.proben ?? "0",
    }),
  },
];

function newKey(key: string) {
  for (const rule of RENAMED) {
    if (rule.from.endsWith(":") ? key.startsWith(rule.from) : key === rule.from)
      return { rule, key: rule.to + key.slice(rule.from.length) };
  }
  return null;
}

/**
 * Schlüssel in settings: alten lesen und entschlüsseln, unter dem neuen Namen mit neuen Feldern schreiben, alten
 * löschen. Gibt es den neuen schon, gilt er, und der alte fällt weg. Lässt sich ein alter nicht entschlüsseln (etwa
 * eine Sicherung ohne secret.key), bleibt er liegen und der Start geht weiter: verloren sind dann nur diese
 * Einstellungen, wie bei jedem Chiffrat ohne Schlüssel.
 */
export async function upgradeSettings(db: Db, cipher: Cipher) {
  const rows = db.select().from(settings).all();
  const keys = new Set(rows.map((r) => r.key));
  for (const row of rows) {
    const target = newKey(row.key);
    if (!target) continue;
    let valueCiphertext: string | null = null;
    if (!keys.has(target.key)) {
      try {
        valueCiphertext = await cipher.encrypt(
          target.rule.convert(await cipher.decrypt(row.valueCiphertext)),
        );
      } catch (error) {
        console.warn(`Einstellung ${row.key} nicht umgestellt (nicht entschlüsselbar): ${error}`);
        continue;
      }
    }
    db.transaction((tx) => {
      if (valueCiphertext)
        tx.insert(settings)
          .values({ key: target.key, valueCiphertext, updatedAt: row.updatedAt })
          .run();
      tx.delete(settings).where(eq(settings.key, row.key)).run();
    });
    keys.add(target.key);
  }
}

const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  );

/**
 * Benennt einen alten Ordner (oder eine Datei) um. Liegt der neue schon da, bleibt er, und der alte wird gelöscht,
 * wenn er entbehrlich ist (`obsolete`: Zwischenstände und Fensterprofile mit nur Größe und Lage des Fensters).
 */
async function move(from: string, to: string, obsolete = false) {
  if (!(await exists(from))) return;
  if (await exists(to)) {
    if (obsolete)
      await rm(from, { recursive: true, force: true }).catch((error) =>
        console.warn(`${from} nicht gelöscht: ${error}`),
      );
    return;
  }
  // Scheitert etwa unter Windows, solange das alte App-Fenster das Profil offen hält; der Start geht weiter, und
  // weil dabei schon das neue Profil entsteht, löscht ein späterer Start das alte (obsolete)
  await rename(from, to).catch((error) =>
    console.warn(`${from} nicht nach ${to} umbenannt: ${error}`),
  );
}

/**
 * Ordner im Datenordner: entpackte Migrationen und Playwright (samt Markierung „vollständig“), das Profil des
 * App-Fensters; dazu das Profil im Datenordner eines Browsers als Flatpak. Vor allem anderen beim Start (main.ts).
 */
export async function moveLegacyFolders(dataDir: string, home = homedir()) {
  await move(join(dataDir, ".migrationen"), join(dataDir, ".migrations"), true);
  await move(join(dataDir, ".laufzeit"), join(dataDir, ".runtime"), true);
  const runtime = join(dataDir, ".runtime");
  for (const entry of await readdir(runtime).catch(() => [])) {
    await move(join(runtime, entry, ".vollstaendig"), join(runtime, entry, ".complete"), true);
  }
  await move(join(dataDir, "fenster"), join(dataDir, WINDOW_PROFILE), true);
  for (const id of FLATPAKS) {
    const data = join(home, ".var", "app", id, "data");
    await move(join(data, "abgeholt-fenster"), join(data, FLATPAK_PROFILE), true);
  }
}
