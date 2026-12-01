import { describe, expect, it } from "vitest";
import { detectFileKind } from "./file-kind.ts";

const bytes = (s: string) => new TextEncoder().encode(s);

describe("detectFileKind", () => {
  it("erkennt PDF, auch mit Bytes davor", () => {
    expect(detectFileKind(bytes("%PDF-1.7\n…"))).toBe("pdf");
    expect(detectFileKind(bytes("\r\n%PDF-1.4"))).toBe("pdf");
  });
  it("erkennt XML mit und ohne Deklaration und BOM", () => {
    expect(detectFileKind(bytes('<?xml version="1.0"?><Invoice/>'))).toBe("xml");
    expect(detectFileKind(bytes("﻿  <rsm:CrossIndustryInvoice/>"))).toBe("xml");
  });
  it("lehnt HTML-Fehlerseiten nicht als PDF an, sondern als nichts Bekanntes ab, wenn kein Tag", () => {
    expect(detectFileKind(bytes("Bitte melden Sie sich an"))).toBeNull();
    expect(detectFileKind(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
  });
});
