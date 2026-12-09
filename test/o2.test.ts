/**
 * Rezept o2-de ohne Portal: Umwandlung der Antworten der JSON-Endpunkte von Mein o2. Alle Werte sind erfunden.
 */
import { describe, expect, it } from "vitest";
import {
  documentUrl,
  fileName,
  type O2Invoice,
  type O2InvoiceInfo,
  subscriptionsPerAccount,
  toInvoices,
} from "../recipes/de/o2/recipe.ts";

const SINCE = "2020-01-01";

const invoice = (over: Partial<O2Invoice> = {}): O2Invoice => ({
  total: { amount: 39.99, currency: "€" },
  date: [2026, 11, 13],
  billDocuments: [{ billNumber: "1234567890/01", documentType: "BILL" }],
  ...over,
});

const answer = (...invoices: O2Invoice[]): O2InvoiceInfo => ({ invoices });

describe("Rezept o2-de: Rechnungen", () => {
  it("wandelt eine Rechnung in Datum, Cent und Rechnungsnummer", () => {
    expect(toInvoices([answer(invoice())], SINCE)).toEqual([
      { id: "1234567890/01", date: "2026-11-13", total: 3999, title: "o2 Rechnung 11/2026" },
    ]);
  });

  it("rundet Beträge auf ganze Cent", () => {
    const total = (amount: number) =>
      toInvoices([answer(invoice({ total: { amount, currency: "€" } }))], SINCE)[0]?.total;
    expect(total(8.06)).toBe(806);
    expect(total(0.29)).toBe(29);
    expect(total(0)).toBe(0);
    expect(total(12.5)).toBe(1250);
  });

  it("nimmt auch die Währung EUR", () => {
    const eur = invoice({ total: { amount: 1, currency: "EUR" } });
    expect(toInvoices([answer(eur)], SINCE)[0]?.total).toBe(100);
  });

  it("lässt Gutschriften negativ", () => {
    const credit = invoice({ total: { amount: -5.1, currency: "€" } });
    expect(toInvoices([answer(credit)], SINCE)[0]).toMatchObject({
      total: -510,
      title: "o2 Gutschrift 11/2026",
    });
    // Gegenprobe: eine Rechnung bleibt positiv
    expect(toInvoices([answer(invoice())], SINCE)[0]?.total).toBe(3999);
  });

  it("nimmt das Rechnungsdokument, nicht andere Dokumente", () => {
    const docs = invoice({
      billDocuments: [
        { billNumber: "1234567890/99", documentType: "EVN" },
        { billNumber: "1234567890/01", documentType: "BILL" },
      ],
    });
    expect(toInvoices([answer(docs)], SINCE)[0]?.id).toBe("1234567890/01");
  });

  it("überspringt Rechnungen vor since, auch wenn ihnen Felder fehlen", () => {
    expect(toInvoices([answer(invoice())], "2026-11-14")).toEqual([]);
    const incomplete = invoice({ total: null, billDocuments: null });
    expect(toInvoices([answer(incomplete)], "2026-11-14")).toEqual([]);
    // Gegenprobe: am Stichtag selbst zählt sie
    expect(toInvoices([answer(invoice())], "2026-11-13")).toHaveLength(1);
  });

  it("nimmt eine Rechnung aus mehreren Antworten nur einmal", () => {
    expect(toInvoices([answer(invoice()), answer(invoice())], SINCE)).toHaveLength(1);
    const other = invoice({
      billDocuments: [{ billNumber: "1234567890/02", documentType: "BILL" }],
    });
    expect(toInvoices([answer(invoice()), answer(other)], SINCE)).toHaveLength(2);
  });

  it("lässt eine ausdrücklich leere Liste leer", () => {
    expect(toInvoices([answer()], SINCE)).toEqual([]);
    expect(toInvoices([], SINCE)).toEqual([]);
  });

  it("scheitert, wenn die Liste in einer Antwort fehlt", () => {
    expect(() => toInvoices([{}], SINCE)).toThrow(/keine Liste/);
    expect(() => toInvoices([{ invoices: null }], SINCE)).toThrow(/keine Liste/);
    // Auch neben einer Antwort mit Rechnungen
    expect(() => toInvoices([answer(invoice()), {}], SINCE)).toThrow(/keine Liste/);
  });

  it("scheitert an einer Rechnung ohne gültiges Datum", () => {
    expect(() => toInvoices([answer(invoice({ date: null }))], SINCE)).toThrow(/kein Datum/);
    expect(() => toInvoices([answer(invoice({ date: [2026, 11] }))], SINCE)).toThrow(/kein Datum/);
    expect(() => toInvoices([answer(invoice({ date: [2026, 13, 1] }))], SINCE)).toThrow(
      /kein Datum/,
    );
    expect(() => toInvoices([answer(invoice({ date: [2026, 11, 0] }))], SINCE)).toThrow(
      /kein Datum/,
    );
    expect(() => toInvoices([answer(invoice({ date: [2026, 11, null] }))], SINCE)).toThrow(
      /kein Datum/,
    );
  });

  it("scheitert an einer Rechnung im Zeitraum ohne Betrag, Währung, Dokument oder Nummer", () => {
    const fails = (over: Partial<O2Invoice>) => () => toInvoices([answer(invoice(over))], SINCE);
    expect(fails({ total: null })).toThrow(/kein Betrag/);
    expect(fails({ total: { amount: null, currency: "€" } })).toThrow(/kein Betrag/);
    expect(fails({ total: { amount: Number.NaN, currency: "€" } })).toThrow(/kein Betrag/);
    expect(fails({ total: { amount: 1, currency: "$" } })).toThrow(/unbekannte Währung/);
    expect(fails({ total: { amount: 1, currency: null } })).toThrow(/unbekannte Währung/);
    expect(fails({ billDocuments: [] })).toThrow(/kein Rechnungsdokument/);
    expect(fails({ billDocuments: null })).toThrow(/kein Rechnungsdokument/);
    expect(fails({ billDocuments: [{ billNumber: "1/01", documentType: "EVN" }] })).toThrow(
      /kein Rechnungsdokument/,
    );
    expect(fails({ billDocuments: [{ billNumber: " ", documentType: "BILL" }] })).toThrow(
      /keine Rechnungsnummer/,
    );
    expect(fails({ billDocuments: [{ billNumber: null, documentType: "BILL" }] })).toThrow(
      /keine Rechnungsnummer/,
    );
    // Gegenprobe: vollständig geht sie durch
    expect(fails({})).not.toThrow();
  });
});

describe("Rezept o2-de: Kundenkonten", () => {
  const account = (...ids: (number | string | null)[]) => ({
    subscriptionInfos: ids.map((subscriptionId) => ({ subscriptionId })),
  });
  const startup = (...accounts: ReturnType<typeof account>[]) => ({
    customerData: { customerInfo: { accountInfos: accounts } },
  });

  it("nimmt je Kundenkonto den ersten Vertrag", () => {
    expect(subscriptionsPerAccount(startup(account(111, 112), account("222")))).toEqual([
      "111",
      "222",
    ]);
  });

  it("überspringt Verträge ohne Kennung bis zum ersten mit", () => {
    expect(subscriptionsPerAccount(startup(account(null, 333)))).toEqual(["333"]);
  });

  it("lässt eine ausdrücklich leere Liste leer", () => {
    expect(subscriptionsPerAccount(startup())).toEqual([]);
  });

  it("scheitert, wenn Kundenkonten oder der Vertrag eines Kundenkontos fehlen", () => {
    expect(() => subscriptionsPerAccount({})).toThrow(/keine Kundenkonten/);
    expect(() => subscriptionsPerAccount({ customerData: null })).toThrow(/keine Kundenkonten/);
    expect(() =>
      subscriptionsPerAccount({ customerData: { customerInfo: { accountInfos: null } } }),
    ).toThrow(/keine Kundenkonten/);
    expect(() => subscriptionsPerAccount(startup(account(111), account()))).toThrow(
      /Kundenkonto 2: kein Vertrag/,
    );
    expect(() => subscriptionsPerAccount(startup(account("abc")))).toThrow(/kein Vertrag/);
  });
});

describe("Rezept o2-de: PDF", () => {
  it("setzt die Rechnungsnummer kodiert in die Adresse", () => {
    expect(documentUrl("1234567890/01")).toBe(
      "https://www.o2online.de/vt-billing/api/billdocument?billNumber=1234567890%2F01&documentType=BILL",
    );
    // Gegenprobe: ein eingeschleuster Parameter bleibt Teil der Nummer
    expect(documentUrl("1&documentType=EVN")).toBe(
      "https://www.o2online.de/vt-billing/api/billdocument?billNumber=1%26documentType%3DEVN&documentType=BILL",
    );
  });

  it("nennt die Datei nach der Rechnungsnummer ohne Schrägstrich", () => {
    expect(fileName("1234567890/01")).toBe("o2-1234567890-01.pdf");
    expect(fileName("../x")).toBe("o2--x.pdf");
  });
});
