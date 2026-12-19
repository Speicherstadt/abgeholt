/**
 * Hilfsfunktionen des Rezepts amazon-seller-central-de: Datum, Download-Nutzlast und Betrag aus
 * erfundenen PDFs (einfacher Font und ToUnicode-CMap). Keine echten Rechnungsdaten.
 */
import { describe, expect, it } from "vitest";
import recipe, {
  extractPdfTotal,
  invoicePayload,
  parsePdfTotal,
  parsePortalDate,
  type SellerFeeInvoiceData,
} from "../recipes/de/amazon-seller-central/recipe.ts";
import { fakeCmapPdf, fakePdf } from "./amazon-seller-central-fake.ts";

describe("Amazon Seller Central: Hilfsfunktionen", () => {
  it("ist ein Browser-Rezept mit Version 1.0.0", () => {
    expect(recipe.kind).toBe("browser");
    expect(recipe.version).toBe("1.0.0");
  });

  it("liest das Enddatum der Portalspalte als ISO-Datum", () => {
    expect(parsePortalDate("Mon Nov 30 23:00:00 UTC 2026")).toBe("2026-11-30");
    expect(parsePortalDate("Mon Nov 30 23:00:00 2026")).toBe("2026-11-30");
    expect(parsePortalDate("Tue Sep 30 22:00:00 UTC 2025")).toBe("2025-09-30");
    expect(parsePortalDate("2026-01-05")).toBe("2026-01-05");
    expect(() => parsePortalDate("irgendwann")).toThrow(/Datum nicht lesbar/);
  });

  it("baut die URL-kodierte Nutzlast mit documentVersionId oder den CtrlP-Feldern", () => {
    const data: SellerFeeInvoiceData = {
      fileType: "PDF",
      invoiceNumber: "DE-TEST-1001",
      endDate: "Mon Nov 30 23:00:00 UTC 2026",
      payeeRegistrationNumber: "DE222222222",
      filterName: "AEU_TEST",
      rarId: "",
      shedDocumentName: "",
      documentVersionId: "urn:alx:ver:test-1",
    };
    expect(invoicePayload(data)).toEqual({
      fileType: "PDF",
      vatInvoiceNumber: "DE-TEST-1001",
      endDate: "Mon%20Nov%2030%2023%3A00%3A00%20UTC%202026",
      payeeRegistrationNumber: "DE222222222",
      filterName: "AEU_TEST",
      documentVersionId: "urn%3Aalx%3Aver%3Atest-1",
    });
    expect(invoicePayload({ ...data, rarId: "rar-1", shedDocumentName: "shed-doc" })).toEqual({
      fileType: "PDF",
      vatInvoiceNumber: "DE-TEST-1001",
      endDate: "Mon%20Nov%2030%2023%3A00%3A00%20UTC%202026",
      payeeRegistrationNumber: "DE222222222",
      filterName: "AEU_TEST",
      rarId: "rar-1",
      shedDocumentName: "shed-doc",
    });
  });

  it("liest Betrag und Währung aus PDF-Text und dreht Gutschriften ins Negative", async () => {
    const invoice = await fakePdf("Gesamtsumme EUR 52.40 EUR 9.96 EUR 62.36");
    expect(await extractPdfTotal(invoice)).toEqual({ total: 6236, currency: "EUR" });
    const credit = await fakePdf("Total -GBP 0.33 -GBP 0.06 -GBP 0.39");
    expect(await extractPdfTotal(credit, true)).toEqual({ total: -39, currency: "GBP" });
    expect(parsePdfTotal(["GESAMT: EUR 17,57"], false)).toEqual({
      total: 1757,
      currency: "EUR",
    });
    expect(parsePdfTotal(["Totali EUR 1.17 EUR 0.00 EUR 1.17"], false)).toEqual({
      total: 117,
      currency: "EUR",
    });
    expect(parsePdfTotal(["Totaal EUR 1.234,56"], false)).toEqual({
      total: 123456,
      currency: "EUR",
    });
    expect(parsePdfTotal(["Łączna PLN 1.58 PLN 0.30 PLN 1.88"], false)).toEqual({
      total: 188,
      currency: "PLN",
    });
    expect(parsePdfTotal(["Łączna -PLN 1.58 -PLN 0.30 -PLN 1.88"], true)).toEqual({
      total: -188,
      currency: "PLN",
    });
    expect(parsePdfTotal(["Totalt SEK 1 234,56 SEK 234,56 SEK 1 469,12"], false)).toEqual({
      total: 146912,
      currency: "SEK",
    });
    expect(parsePdfTotal(["Att betala SEK 99,50"], false)).toEqual({
      total: 9950,
      currency: "SEK",
    });
    expect(parsePdfTotal(["Total EUR 1.5"], false)).toEqual({
      total: 150,
      currency: "EUR",
    });
    expect(parsePdfTotal(["ohne Gesamtsumme"], false)).toBeNull();
  });

  it("liest einen Betrag über eine ToUnicode-CMap aus einem PDF", async () => {
    const pdf = await fakeCmapPdf("Gesamtsumme EUR 52.40 EUR 9.96 EUR 62.36");
    expect(await extractPdfTotal(pdf)).toEqual({ total: 6236, currency: "EUR" });
  });
});
