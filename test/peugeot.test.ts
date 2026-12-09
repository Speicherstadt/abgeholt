/**
 * Rezept peugeot ohne Portal: Umwandlung der Liste aus `SAMS_LCC009_MyInvoices.getMyInvoices`, Antworten des
 * Aura-Frameworks und das PDF aus `getInvoicePDF`. Alle Werte sind erfunden.
 */
import { describe, expect, it } from "vitest";
import {
  auraReturnValue,
  isAccountPage,
  type PeugeotInvoice,
  parseAmount,
  parseDate,
  pdfFromBase64,
  toInvoices,
} from "../recipes/global/peugeot/recipe.ts";

const SINCE = "2020-01-01";

const invoice = (over: Partial<PeugeotInvoice> = {}): PeugeotInvoice => ({
  invoicenumber: "N°00000001",
  invoicedate: "10.11.2026",
  totalInteger: "€12",
  totalDecimal: ".00",
  zuoraId: "0".repeat(32),
  ...over,
});

describe("Rezept peugeot: Liste", () => {
  it("wandelt eine Rechnung in Nummer, Datum und Cent", () => {
    expect(toInvoices([invoice()], SINCE)).toEqual([
      {
        id: "00000001",
        date: "2026-11-10",
        total: 1200,
        title: "Peugeot invoice 00000001",
        data: { zuoraId: "0".repeat(32) },
      },
    ]);
  });

  it("liest Datum mit Punkt oder Schrägstrich, Tag zuerst", () => {
    expect(parseDate("10.11.2026")).toBe("2026-11-10");
    expect(parseDate("1/2/2026")).toBe("2026-02-01");
    expect(parseDate("31.02.2026")).toBeNull();
    expect(parseDate("10. 11. 2026")).toBe("2026-11-10");
    expect(parseDate("2026. 11. 10.")).toBe("2026-11-10");
    expect(parseDate("2026-11-10")).toBeNull();
    expect(parseDate(undefined)).toBeNull();
  });

  it("liest Beträge mit Tausenderpunkt, Komma und Währung", () => {
    expect(parseAmount("€1.234", ",56")).toEqual({ total: 123456, currency: "EUR" });
    expect(parseAmount("12 €", "")).toEqual({ total: 1200, currency: "EUR" });
    expect(parseAmount("£9", ".5")).toEqual({ total: 950, currency: "GBP" });
    expect(parseAmount("CHF 15", ".90")).toEqual({ total: 1590, currency: "CHF" });
    expect(parseAmount("CHF 15", ".-")).toEqual({ total: 1500, currency: "CHF" });
    expect(parseAmount("SEK 129", ",00")).toEqual({ total: 12900, currency: "SEK" });
    expect(parseAmount("129 kr", ",00")?.currency).toBeNull();
    expect(parseAmount("", ".00")).toBeNull();
  });

  it("gibt eine Währung außer Euro mit", () => {
    expect(toInvoices([invoice({ totalInteger: "£10" })], SINCE)[0]?.currency).toBe("GBP");
  });

  it("macht Gutschriften negativ", () => {
    expect(toInvoices([invoice({ totalInteger: "-€12" })], SINCE)[0]?.total).toBe(-1200);
    expect(toInvoices([invoice({ totalInteger: "€-12" })], SINCE)[0]?.total).toBe(-1200);
  });

  it("überspringt Rechnungen vor since", () => {
    expect(toInvoices([invoice()], "2026-11-11")).toEqual([]);
  });

  it("lässt eine ausdrücklich leere Liste leer", () => {
    expect(toInvoices([], SINCE)).toEqual([]);
  });

  it("scheitert an einer Rechnung ohne Datum, auch vor since", () => {
    expect(() => toInvoices([invoice({ invoicedate: "" })], "2030-01-01")).toThrow(/no date/);
  });

  it("scheitert an einer Rechnung im Zeitraum ohne Nummer, Betrag, Währung oder Dokument", () => {
    expect(() => toInvoices([invoice({ invoicenumber: "N°" })], SINCE)).toThrow(/no number/);
    expect(() => toInvoices([invoice({ invoicenumber: undefined })], SINCE)).toThrow(/no number/);
    expect(() => toInvoices([invoice({ totalInteger: "€" })], SINCE)).toThrow(/no amount/);
    expect(() => toInvoices([invoice({ totalInteger: "12" })], SINCE)).toThrow(/unknown currency/);
    expect(() => toInvoices([invoice({ zuoraId: "" })], SINCE)).toThrow(/no document ID/);
  });
});

describe("Rezept peugeot: Aura-Antworten", () => {
  const ok = (id: string, returnValue: unknown) => ({ id, state: "SUCCESS", returnValue });

  it("liefert den Rückgabewert einer erfolgreichen Aktion", () => {
    const body = JSON.stringify({ actions: [ok("6;a", [invoice()])] });
    expect(auraReturnValue(body, "6;a")).toEqual([invoice()]);
    expect(auraReturnValue(`while(1);${body}`, "6;a")).toEqual([invoice()]);
  });

  it("wählt in einer gebündelten Antwort die Aktion mit der eigenen Kennung", () => {
    const body = JSON.stringify({ actions: [ok("5;a", []), ok("6;a", [invoice()])] });
    expect(auraReturnValue(body, "6;a")).toEqual([invoice()]);
    expect(() => auraReturnValue(body, "7;a")).toThrow(/action missing/);
  });

  it("meldet eine abgelaufene Sitzung ohne Inhalt der Antwort", () => {
    const body =
      '*/{"event":{"descriptor":"markup://aura:clientOutOfSync"},"exceptionMessage":"x"}/*ERROR*/';
    expect(() => auraReturnValue(body, "6;a")).toThrow(/^Peugeot: session expired or page updated/);
  });

  it("scheitert an einer fehlgeschlagenen Aktion und an Unlesbarem", () => {
    expect(() =>
      auraReturnValue(JSON.stringify({ actions: [{ id: "6;a", state: "ERROR" }] }), "6;a"),
    ).toThrow(/action ERROR/);
    expect(() => auraReturnValue("<html>", "6;a")).toThrow(/unexpected answer/);
  });

  it("nimmt als PDF nur Base64, das mit %PDF- beginnt", () => {
    const pdf = Buffer.from("%PDF-1.5\n…").toString("base64");
    expect(new TextDecoder().decode(pdfFromBase64(pdf).slice(0, 5))).toBe("%PDF-");
    expect(() => pdfFromBase64(Buffer.from("<html>").toString("base64"))).toThrow(/not a PDF/);
    expect(() => pdfFromBase64(null)).toThrow(/no PDF/);
  });
});

describe("Rezept peugeot: angemeldet", () => {
  it("erkennt nur Seiten von My account, nicht den Anmeldeweg", () => {
    const at = (path: string) =>
      isAccountPage(new URL(`https://account.services-store.peugeot.com${path}`));
    expect(at("/myaccountpeugeot/s/")).toBe(true);
    expect(at("/myaccountpeugeot/s/my-personal-information")).toBe(true);
    expect(at("/myaccountpeugeot/services/auth/sso/AP_SAMS")).toBe(false);
    expect(at("/myaccountpeugeot/s/login/")).toBe(false);
    expect(at("/myaccountpeugeot/sfsites/x")).toBe(false);
    expect(isAccountPage(new URL("https://id-dcr.peugeot.com/myaccountpeugeot/s/"))).toBe(false);
  });
});
