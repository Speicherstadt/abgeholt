/**
 * Der Quelltext eines Rezepts, wie Bun ihn ausführt: ohne Kommentare und mit einheitlichen Abständen. Die Prüfungen
 * auf Imports sind Textmuster; „import (x)“, ein Kommentar oder ein Umbruch vor der Klammer gingen sonst an ihnen
 * vorbei (GHSA-grff-jm39-4mvf). Lässt sich der Text nicht übersetzen, bleibt er, wie er ist (er läuft dann auch nicht).
 */
export function normalizedSource(source: string): string {
  try {
    return new Bun.Transpiler({ loader: "ts" }).transformSync(source);
  } catch {
    return source;
  }
}
