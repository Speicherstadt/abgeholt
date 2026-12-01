/** Erkennt am Inhalt, ob eine Datei ein PDF oder ein XML (E-Rechnung) ist. */
export type FileKind = "pdf" | "xml";

export const contentTypes: Record<FileKind, string> = {
  pdf: "application/pdf",
  xml: "application/xml",
};

export function detectFileKind(bytes: Uint8Array): FileKind | null {
  // PDF: "%PDF-" in den ersten 1024 Bytes (manche Erzeuger setzen Müll davor)
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 1024));
  if (head.includes("%PDF-")) return "pdf";
  // XML: nach BOM und Leerraum beginnt es mit "<"
  const text = new TextDecoder("utf-8").decode(bytes.subarray(0, 512)).replace(/^﻿/, "");
  if (/^\s*<(\?xml|[A-Za-z_][\w.:-]*)/.test(text)) return "xml";
  return null;
}
