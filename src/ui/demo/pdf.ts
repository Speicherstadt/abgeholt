/** Eine einfache Beispielrechnung als PDF für die Vorschau der Demo, ohne Bibliothek. */
import type { Invoice } from "../api.ts";

/** Text für einen PDF-String: Klammern und Backslash maskiert, nur Latin-1 */
const pdfText = (text: string) =>
  text.replace(/[^\x20-\xff]/g, "?").replace(/[\\()]/g, (c) => `\\${c}`);

const formatAmount = (cents: number | null, currency: string | null) =>
  cents === null
    ? ""
    : `${(cents / 100).toFixed(2).replace(".", ",")} ${currency === "USD" ? "USD" : "EUR"}`;

export function samplePdf(invoice: Omit<Invoice, "deliveries">, accountName: string): Blob {
  const lines: [number, number, string][] = [
    [20, 760, "Beispielrechnung"],
    [11, 730, `Nummer: ${invoice.invoiceId}`],
    [11, 712, `Datum: ${invoice.date}`],
    [11, 694, `Konto: ${accountName}`],
    [11, 676, `${invoice.title ?? ""}`],
    [14, 630, `Betrag: ${formatAmount(invoice.total, invoice.currency)}`],
    [9, 80, "Demo von Abgeholt mit ausgedachten Daten. Keine echte Rechnung."],
  ];
  const content = lines
    .map(([size, y, text]) => `BT /F1 ${size} Tf 60 ${y} Td (${pdfText(text)}) Tj ET`)
    .join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((obj, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  // Latin-1 Byte für Byte, damit die Offsets stimmen
  const bytes = Uint8Array.from(pdf, (c) => c.charCodeAt(0) & 0xff);
  return new Blob([bytes], { type: "application/pdf" });
}
