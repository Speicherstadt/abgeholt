/**
 * Baut Abgeholt als eine Datei (`bun run app`): erst die Oberfläche (vite build), dann ein erzeugter Einstieg
 * (.app/start.ts), der Rezepte mit README, die gebaute Oberfläche und die Migrationen einbettet, daraus
 * `bun build --compile`. Ohne Argument für dieses System, sonst je Ziel, etwa:
 *
 *   bun scripts/app.ts linux-x64 linux-arm64 windows-x64 darwin-arm64 darwin-x64
 *
 * Ergebnis in out/: abgeholt-<ziel>[.exe].
 */
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";

const root = join(import.meta.dirname, "..");
const app = join(root, ".app");
const ZIELE = ["linux-x64", "linux-arm64", "windows-x64", "darwin-arm64", "darwin-x64"] as const;

async function dateien(ordner: string): Promise<string[]> {
  const eintraege = await readdir(ordner, { withFileTypes: true });
  const alle = await Promise.all(
    eintraege.map((e) =>
      e.isDirectory() ? dateien(join(ordner, e.name)) : [join(ordner, e.name)],
    ),
  );
  return alle.flat().sort();
}

/** Import-Pfad aus .app/ heraus, immer mit / */
const pfad = (datei: string) => relative(app, datei).split("\\").join("/");

async function einstiegSchreiben(version: string) {
  const zeilen = ['import { setzeEingebettet } from "../src/server/eingebettet.ts";'];
  const rezepte: string[] = [];
  for (const id of (await readdir(join(root, "recipes"))).sort()) {
    const ordner = join(root, "recipes", id);
    if (
      id.startsWith(".") ||
      id.startsWith("_") ||
      !(await Bun.file(join(ordner, "recipe.ts")).exists())
    )
      continue;
    const n = rezepte.length;
    zeilen.push(`import r${n} from "${pfad(join(ordner, "recipe.ts"))}";`);
    const readme = await Bun.file(join(ordner, "README.md")).exists();
    if (readme)
      zeilen.push(`import t${n} from "${pfad(join(ordner, "README.md"))}" with { type: "text" };`);
    rezepte.push(
      `{ id: ${JSON.stringify(id)}, mod: { default: r${n} }, readme: ${readme ? `t${n}` : "null"}, quelle: ${JSON.stringify(await readFile(join(ordner, "recipe.ts"), "utf8"))} }`,
    );
  }
  const ui: string[] = [];
  for (const [n, datei] of (await dateien(join(root, "dist"))).entries()) {
    zeilen.push(`import u${n} from "${pfad(datei)}" with { type: "file" };`);
    ui.push(
      `${JSON.stringify(`/${relative(join(root, "dist"), datei).split("\\").join("/")}`)}: u${n}`,
    );
  }
  const migrationen: string[] = [];
  for (const [n, datei] of (await dateien(join(root, "drizzle"))).entries()) {
    if (!/\.(sql|json)$/.test(datei) || datei.endsWith("_snapshot.json")) continue;
    zeilen.push(`import m${n} from "${pfad(datei)}" with { type: "text" };`);
    migrationen.push(
      `${JSON.stringify(relative(join(root, "drizzle"), datei).split("\\").join("/"))}: m${n}`,
    );
  }
  // playwright-core als Dateien, nicht als Code: Es liest zur Laufzeit Dateien relativ zu seinem Ordner
  const pwOrdner = join(root, "node_modules", "playwright-core");
  const pwVersion = (
    JSON.parse(await readFile(join(pwOrdner, "package.json"), "utf8")) as { version: string }
  ).version;
  const pw: string[] = [];
  for (const [n, datei] of (await dateien(pwOrdner)).entries()) {
    const rel = relative(pwOrdner, datei).split("\\").join("/");
    if (rel.startsWith("types/") || rel.endsWith(".d.ts")) continue;
    zeilen.push(`import p${n} from "${pfad(datei)}" with { type: "file" };`);
    pw.push(`${JSON.stringify(rel)}: p${n}`);
  }
  zeilen.push(
    "",
    "setzeEingebettet({",
    `  version: ${JSON.stringify(version)},`,
    // Als Text eingesetzt, nicht importiert: Bun bündelt sonst denselben Pfad als Code und als Text
    `  vertrag: ${JSON.stringify(await readFile(join(root, "src", "recipe", "contract.ts"), "utf8"))},`,
    `  rezepte: [${rezepte.join(", ")}],`,
    `  ui: { ${ui.join(", ")} },`,
    `  migrationen: { ${migrationen.join(", ")} },`,
    `  playwright: { version: ${JSON.stringify(pwVersion)}, dateien: { ${pw.join(", ")} } },`,
    "});",
    'await import("../src/server/main.ts");',
    "",
  );
  await rm(app, { recursive: true, force: true });
  await mkdir(app, { recursive: true });
  await writeFile(join(app, "start.ts"), zeilen.join("\n"));
}

async function bauen(ziel: string | null) {
  const exe = ziel?.startsWith("windows") || (!ziel && process.platform === "win32") ? ".exe" : "";
  const outfile = join(root, "out", `abgeholt${ziel ? `-${ziel}` : ""}${exe}`);
  // Playwright nicht mitbündeln: die App lädt es aus den eingebetteten Dateien (src/recipe/playwright.ts)
  const argumente = [
    "build",
    "--compile",
    "--minify",
    "--external",
    "playwright",
    "--external",
    "playwright-core",
    join(app, "start.ts"),
    "--outfile",
    outfile,
  ];
  if (ziel) argumente.push(`--target=bun-${ziel}`);
  // Unter Windows kein Konsolenfenster: Abgeholt läuft im Hintergrund, die Oberfläche im Browser
  if (exe) argumente.push("--windows-hide-console");
  const proc = Bun.spawn(["bun", ...argumente], {
    cwd: root,
    stdout: "inherit",
    stderr: "inherit",
  });
  if ((await proc.exited) !== 0)
    throw new Error(`Bauen für ${ziel ?? "dieses System"} gescheitert`);
  console.log(
    `${relative(root, outfile)}: ${((await Bun.file(outfile).size) / 1e6).toFixed(0)} MB`,
  );
}

const ziele = process.argv.slice(2);
for (const z of ziele) {
  if (!(ZIELE as readonly string[]).includes(z))
    throw new Error(`Unbekanntes Ziel ${z}; möglich: ${ZIELE.join(", ")}`);
}
if (!(await Bun.file(join(root, "dist", "index.html")).exists())) {
  throw new Error("Erst die Oberfläche bauen: bun run build");
}
const { version } = JSON.parse(await readFile(join(root, "package.json"), "utf8")) as {
  version: string;
};
await einstiegSchreiben(version);
for (const ziel of ziele.length ? ziele : [null]) await bauen(ziel);
