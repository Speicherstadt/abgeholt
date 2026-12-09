/**
 * Rezept freenet-de ohne Portal: Umwandlung der Rechnungen aus der GraphQL-API des Online-Service. Alle Werte sind
 * erfunden.
 */
import { describe, expect, it } from "vitest";
import { type FreenetInvoice, toInvoices } from "../recipes/de/freenet/recipe.ts";

const SINCE = "2020-01-01";
const PDF = "https://api.md.de/v1/invoice/invoices/MC.X0000000001/pdf";

const invoice = (over: Partial<FreenetInvoice> = {}): FreenetInvoice => ({
  id: "MC.X0000000001",
  invoiceDate: "2026-12-04T00:00:00.000Z",
  taxIncludedTotal: "7.99",
  documentReferences: [
    { type: "Rechnung", url: PDF, contentType: "pdf" },
    { type: "Rechnung", url: PDF.replace("/pdf", "/csv"), contentType: "csv" },
    { type: "EVN", url: PDF.replace("invoices", "itemizedInvoices"), contentType: "pdf" },
  ],
  ...over,
});

describe("Rezept freenet-de: Liste", () => {
  it("wandelt eine Rechnung in Datum, Cent und die Adresse des Rechnungs-PDFs", () => {
    expect(toInvoices([invoice()], SINCE)).toEqual([
      {
        id: "MC.X0000000001",
        date: "2026-12-04",
        total: 799,
        title: "freenet Rechnung 12/2026",
        data: { pdf: PDF },
      },
    ]);
  });

  it("rundet Beträge auf ganze Cent", () => {
    expect(toInvoices([invoice({ taxIncludedTotal: "8.06" })], SINCE)[0]?.total).toBe(806);
    expect(toInvoices([invoice({ taxIncludedTotal: "0.29" })], SINCE)[0]?.total).toBe(29);
    expect(toInvoices([invoice({ taxIncludedTotal: "0" })], SINCE)[0]?.total).toBe(0);
  });

  it("nimmt das PDF der Rechnung, nicht den Einzelverbindungsnachweis", () => {
    const evnFirst = invoice({
      documentReferences: [
        {
          type: "EVN",
          url: "https://api.md.de/v1/invoice/itemizedInvoices/X/pdf",
          contentType: "pdf",
        },
        { type: "Rechnung", url: PDF, contentType: "pdf" },
      ],
    });
    expect(toInvoices([evnFirst], SINCE)[0]?.data).toEqual({ pdf: PDF });
  });

  it("überspringt Rechnungen vor since, auch wenn ihnen Felder fehlen", () => {
    expect(toInvoices([invoice()], "2026-12-05")).toEqual([]);
    expect(toInvoices([invoice({ id: null, taxIncludedTotal: null })], "2026-12-05")).toEqual([]);
  });

  it("nimmt eine Rechnung an mehreren Kundenkonten nur einmal", () => {
    expect(toInvoices([invoice(), invoice()], SINCE)).toHaveLength(1);
    expect(toInvoices([invoice(), invoice({ id: "MC.X0000000002" })], SINCE)).toHaveLength(2);
  });

  it("lässt eine ausdrücklich leere Liste leer", () => {
    expect(toInvoices([], SINCE)).toEqual([]);
  });

  it("scheitert an einer Rechnung im Zeitraum ohne Datum, Kennung, Betrag oder PDF", () => {
    expect(() => toInvoices([invoice({ invoiceDate: null })], SINCE)).toThrow(/kein Datum/);
    expect(() => toInvoices([invoice({ invoiceDate: "04.12.2026" })], SINCE)).toThrow(/kein Datum/);
    expect(() => toInvoices([invoice({ id: "" })], SINCE)).toThrow(/keine Kennung/);
    expect(() => toInvoices([invoice({ taxIncludedTotal: null })], SINCE)).toThrow(/kein Betrag/);
    expect(() => toInvoices([invoice({ taxIncludedTotal: "abc" })], SINCE)).toThrow(/kein Betrag/);
    expect(() => toInvoices([invoice({ documentReferences: [] })], SINCE)).toThrow(/kein PDF/);
    expect(() => toInvoices([invoice({ documentReferences: null })], SINCE)).toThrow(/kein PDF/);
  });

  it("schickt das Token nie an eine fremde Adresse aus der Antwort", () => {
    const elsewhere = (url: string) =>
      invoice({ documentReferences: [{ type: "Rechnung", url, contentType: "pdf" }] });
    expect(() => toInvoices([elsewhere("https://evil.example/x.pdf")], SINCE)).toThrow(/kein PDF/);
    expect(() => toInvoices([elsewhere("http://api.md.de/x/pdf")], SINCE)).toThrow(/kein PDF/);
    expect(() => toInvoices([elsewhere("https://api.md.de.evil.example/x")], SINCE)).toThrow(
      /kein PDF/,
    );
    // Gegenprobe: die echte Adresse geht durch
    expect(toInvoices([elsewhere(PDF)], SINCE)).toHaveLength(1);
  });
});
