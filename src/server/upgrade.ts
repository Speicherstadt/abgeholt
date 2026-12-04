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
export function upgradeAccessState(state: StoredAccess) {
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
 * löschen. Gibt es den neuen schon, gilt er, und der alte fällt weg.
 */
export async function upgradeSettings(db: Db, cipher: Cipher) {
  const rows = db.select().from(settings).all();
  const keys = new Set(rows.map((r) => r.key));
  for (const row of rows) {
    const target = newKey(row.key);
    if (!target) continue;
    const valueCiphertext = keys.has(target.key)
      ? null
      : await cipher.encrypt(target.rule.convert(await cipher.decrypt(row.valueCiphertext)));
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
 * Benennt einen alten Ordner (oder eine Datei) um. Liegt der neue schon da, bleibt er: Zwischenstände (`obsolete`)
 * werden dann gelöscht, alles andere bleibt unangetastet liegen.
 */
async function move(from: string, to: string, obsolete = false) {
  if (!(await exists(from))) return;
  if (await exists(to)) {
    if (obsolete) await rm(from, { recursive: true, force: true });
    return;
  }
  await rename(from, to);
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
  await move(join(dataDir, "fenster"), join(dataDir, WINDOW_PROFILE));
  for (const id of FLATPAKS) {
    const data = join(home, ".var", "app", id, "data");
    await move(join(data, "abgeholt-fenster"), join(data, FLATPAK_PROFILE));
  }
}
