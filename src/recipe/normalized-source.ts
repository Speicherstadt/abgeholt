/** Marken, die in runnableSource für die freien Namen require und import.meta stehen */
const MARKERS = { require: "__abgeholt_require__", "import.meta": "__abgeholt_import_meta__" };
/** Was nach Code aussieht, der ohne ESM-Export als CommonJS an require kommt */
const COMMONJS = /\b(?:module|exports|arguments|this)\b/;

export interface RunnableSource {
  /** Ohne Kommentare und mit einheitlichen Abständen */
  code: string;
  /** Ziele der Imports mit festem Pfad und der Re-Exporte; Texte im Rezept zählen nicht */
  imports: string[];
  /** Freie Verwendungen von require, import.meta oder CommonJS, egal in welcher Schreibweise */
  loaders: string[];
}

/**
 * Der Quelltext eines Rezepts, wie Bun ihn ausführt. Die Prüfungen auf Imports waren reine Textmuster; „import (x)“,
 * ein Kommentar oder ein Umbruch vor der Klammer, „require.call“ oder ein Name in Anführungszeichen gingen an ihnen
 * vorbei (GHSA-grff-jm39-4mvf). Hier liest Buns Parser den Text. Lässt er sich nicht übersetzen, bleibt er, wie er ist
 * (er läuft dann auch nicht).
 */
export function runnableSource(source: string): RunnableSource {
  try {
    const plain = new Bun.Transpiler({ loader: "ts" });
    const { exports } = plain.scan(source);
    const imports = plain
      .scanImports(source)
      .filter((i) => i.kind !== "require-call") // require steht in loaders
      .map((i) => i.path);
    const code = new Bun.Transpiler({ loader: "ts", define: MARKERS }).transformSync(source);
    const loaders = Object.entries(MARKERS)
      .filter(([, marker]) => code.includes(marker))
      .map(([name]) => name);
    if (exports.length === 0 && COMMONJS.test(code)) loaders.push("CommonJS");
    return { code, imports, loaders };
  } catch {
    return { code: source, imports: [], loaders: [] };
  }
}
