/**
 * Kennung und Ordner eines Rezepts im Repo, in beide Richtungen eindeutig: `recipes/<land>/<name>` hat die Kennung
 * `<name>-<land>` (`de/amazon` → `amazon-de`), `recipes/global/<name>` die Kennung `<name>` (`global/github` →
 * `github`). Ein Land ist ein Kürzel aus zwei Kleinbuchstaben; ein neues Land braucht nur einen neuen Ordner.
 * Darum darf ein globales Rezept nicht auf `-` und zwei Buchstaben enden, sonst wäre es von einem Länderrezept nicht
 * zu unterscheiden. Ohne Imports, damit auch die Oberfläche es nutzen kann (scripts/modulgrenzen.ts).
 */

/** Ordner für Rezepte, die kein bestimmtes Land brauchen */
const GLOBAL_FOLDER = "global";

const NAME = /^[a-z0-9][a-z0-9-]*$/;
const COUNTRY = /^[a-z]{2}$/;
const COUNTRY_SUFFIX = /^(.+)-([a-z]{2})$/;

/** Kennung zum Ordner unter recipes/, etwa `de/amazon` oder `recipes/global/github`; wirft bei einem ungültigen */
export function recipeIdFromPath(path: string): string {
  const parts = path
    .replace(/^recipes\//, "")
    .replace(/\/+$/, "")
    .split("/");
  const [folder, name] = parts;
  if (parts.length !== 2 || !folder || !name || !NAME.test(name))
    throw new Error(
      `„${path}“ ist kein Rezeptordner: erwartet recipes/<land>/<name> oder recipes/global/<name>`,
    );
  if (folder === GLOBAL_FOLDER) {
    if (COUNTRY_SUFFIX.test(name))
      throw new Error(
        `„${path}“: Ein globales Rezept endet nicht auf ein Länderkürzel; ein Rezept für ein Land gehört nach recipes/<land>/`,
      );
    return name;
  }
  if (!COUNTRY.test(folder))
    throw new Error(
      `„${path}“: Der Ordner „${folder}“ ist weder global noch ein Länderkürzel aus zwei Buchstaben`,
    );
  return `${name}-${folder}`;
}

/** Ordner unter recipes/ zur Kennung, etwa `amazon-de` → `de/amazon`, `github` → `global/github` */
export function recipePathFromId(id: string): string {
  if (!NAME.test(id)) throw new Error(`„${id}“ ist keine Kennung: Kleinbuchstaben, Ziffern und -`);
  const country = COUNTRY_SUFFIX.exec(id);
  return country ? `${country[2]}/${country[1]}` : `${GLOBAL_FOLDER}/${id}`;
}

/** Wie ein Rezept im Repo den Vertrag importiert (recipes/<land>/<name>/recipe.ts) */
const REPO_CONTRACT = "../../../src/recipe/contract.ts";
/** Wie ein eigenes Rezept im Datenordner ihn importiert (recipes/<kennung>/recipe.ts, eine Ebene weniger) */
export const OWN_CONTRACT = "../../src/recipe/contract.ts";

const replaceImport = (source: string, from: string, to: string) =>
  source.replace(
    new RegExp(`(["'])${from.replace(/[./]/g, "\\$&")}\\1`, "g"),
    (_m, quote: string) => `${quote}${to}${quote}`,
  );

/** Quelltext eines Rezepts aus dem Repo so, wie er als eigenes Rezept im Datenordner lädt */
export const toOwnRecipeSource = (source: string) =>
  replaceImport(source, REPO_CONTRACT, OWN_CONTRACT);

/** Quelltext eines eigenen Rezepts so, wie er im Repo unter recipes/<land>/<name>/ liegt */
export const toRepoRecipeSource = (source: string) =>
  replaceImport(source, OWN_CONTRACT, REPO_CONTRACT);
