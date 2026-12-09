/**
 * Rezept setapp ohne Portal: Umwandlung der Quittungen aus `user-api.setapp.com/v1/invoices` und der Weg zur
 * Paddle-Rechnungsseite. Alle Werte sind erfunden.
 */
import type { APIRequestContext } from "playwright";
import { describe, expect, it } from "vitest";
import { receiptUrl, type SetappInvoice, toInvoices } from "../recipes/global/setapp/recipe.ts";

const SINCE = "2020-01-01";

const receipt = (over: Partial<SetappInvoice> = {}): SetappInvoice => ({
  id: "SA0000000X1",
  payment_date: 1_796_083_200, // 2026-12-01T00:00:00Z
  amount: 11.89,
  currency: "usd",
  status: "paid",
  ...over,
});

/** Antwortet auf jede Anfrage mit Status und Location; merkt sich die Anfragen */
function fakeRequest(status: number, location?: string) {
  const calls: { url: string; headers: Record<string, string> | undefined }[] = [];
  const request = {
    get: async (url: string, options?: { headers?: Record<string, string> }) => {
      calls.push({ url, headers: options?.headers });
      return {
        status: () => status,
        headers: () => (location ? { location } : {}),
      };
    },
  } as unknown as APIRequestContext;
  return { request, calls };
}

describe("setapp: toInvoices", () => {
  it("maps a paid receipt to date, cents and currency", () => {
    expect(toInvoices([receipt()], SINCE)).toEqual([
      {
        id: "SA0000000X1",
        date: "2026-12-01",
        total: 1189,
        currency: "USD",
        title: "Setapp membership",
      },
    ]);
  });

  it("rounds amounts to whole cents", () => {
    expect(toInvoices([receipt({ amount: 9.99 })], SINCE)[0]?.total).toBe(999);
    expect(toInvoices([receipt({ amount: 0.29 })], SINCE)[0]?.total).toBe(29);
  });

  it("skips receipts that are not paid", () => {
    expect(
      toInvoices([receipt({ status: "refunded" }), receipt({ id: "SA0000000X2" })], SINCE),
    ).toHaveLength(1);
  });

  it("skips receipts before since", () => {
    expect(toInvoices([receipt()], "2026-12-02")).toEqual([]);
  });

  it("keeps an explicitly empty list empty", () => {
    expect(toInvoices([], SINCE)).toEqual([]);
  });

  it("fails on a receipt in the period without ID, date, amount or currency", () => {
    const broken = (over: Record<string, unknown>) => [receipt(over as Partial<SetappInvoice>)];
    expect(() => toInvoices(broken({ id: "" }), SINCE)).toThrow(/no ID/);
    expect(() => toInvoices(broken({ payment_date: undefined }), SINCE)).toThrow(/no date/);
    expect(() => toInvoices(broken({ amount: undefined }), SINCE)).toThrow(/no amount/);
    expect(() => toInvoices(broken({ currency: undefined }), SINCE)).toThrow(/no currency/);
  });
});

describe("setapp: receiptUrl", () => {
  it("follows the redirect to Paddle and sends the token as a header, not in the URL", async () => {
    const paddle = "https://my.paddle.com/receipt/1-2/3-abc";
    const { request, calls } = fakeRequest(301, paddle);
    expect(await receiptUrl(request, "SA0000000X1", "secret-token")).toBe(paddle);
    expect(calls[0]?.url).not.toContain("secret-token");
    expect(calls[0]?.headers?.authorization).toBe("Bearer secret-token");
  });

  it("fails without the token in the message when Setapp does not redirect to Paddle", async () => {
    const { request } = fakeRequest(401);
    await expect(receiptUrl(request, "SA0000000X1", "secret-token")).rejects.toThrow(
      /^Receipt does not lead to Paddle \(HTTP 401\)$/,
    );
  });

  it("rejects a redirect to another host", async () => {
    const { request } = fakeRequest(302, "https://example.com/receipt");
    await expect(receiptUrl(request, "SA0000000X1", "t")).rejects.toThrow(/Paddle/);
  });
});
