import type { Page } from "playwright";
import { defineBrowserRecipe } from "../../../src/recipe/contract.ts";

const historyUrl = "https://platform.openai.com/settings/organization/billing/history";
const endpoint = "https://api.openai.com/v1/dashboard/billing/invoices";

interface Invoice {
  number: string;
  created: number;
  total: number;
  currency?: string;
  status: string;
  pdf_url: string;
}

async function readPage(page: Page, first: boolean) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) => r.request().method() === "GET" && r.url().split("?")[0] === endpoint,
    ),
    first
      ? page.goto(historyUrl, { waitUntil: "domcontentloaded" })
      : page.getByRole("button", { name: "Next invoices page", exact: true }).click(),
  ]);
  if (!response.ok()) throw new Error(`Billing history: HTTP ${response.status()}`);
  const result: { data: Invoice[]; has_more: boolean } = await response.json();
  if (!Array.isArray(result?.data) || typeof result.has_more !== "boolean") {
    throw new Error("Missing invoice list or pagination flag");
  }
  if (result.has_more && !result.data.length) throw new Error("Empty intermediate invoice page");
  return result;
}

export default defineBrowserRecipe({
  id: "openai",
  name: "OpenAI Platform",
  version: "1.0.0",
  loginUrl: historyUrl,
  hosts: [
    "platform.openai.com",
    "auth.openai.com",
    "api.openai.com",
    "pay.stripe.com",
    "invoice.stripe.com",
  ],

  async isLoggedIn({ page, step }) {
    return step("Check billing access", async () => {
      if (page.url() === "about:blank")
        await page.goto(historyUrl, { waitUntil: "domcontentloaded" });
      const url = new URL(page.url());
      if (url.hostname !== "platform.openai.com" || /login|auth/.test(url.pathname)) return false;
      return page
        .getByRole("radio", { name: "Billing history", exact: true })
        .waitFor({ timeout: 20000 })
        .then(
          () => true,
          () => false,
        );
    });
  },

  async listInvoices({ page, step }, { since }) {
    const invoices = [];
    const seen = new Set<string>();
    for (let n = 1; ; n++) {
      const { data, has_more } = await step(`Read invoice page ${n}`, () =>
        readPage(page, n === 1),
      );
      for (const item of data) {
        if (!Number.isSafeInteger(item.created) || item.created <= 0) {
          throw new Error("Invalid invoice date");
        }
        const date = new Date(item.created * 1000).toISOString().slice(0, 10);
        if (date < since || item.status === "draft" || item.status === "void") continue;
        const id = item.number?.trim();
        if (!id || !Number.isSafeInteger(item.total))
          throw new Error("Missing invoice number or total");
        if (seen.has(id)) throw new Error("Repeated invoice in billing history");
        seen.add(id);
        // The dashboard currently shows USD but omits currency from its JSON.
        const currency = item.currency?.toUpperCase() ?? "USD";
        if (!/^[A-Z]{3}$/.test(currency)) throw new Error("Invalid invoice currency");
        invoices.push({ id, date, total: item.total, currency, data: item.pdf_url });
      }
      if (
        !has_more ||
        data.every((i) => new Date(i.created * 1000).toISOString().slice(0, 10) < since)
      )
        break;
      const number = data.find((i) => i.number)?.number;
      if (!number) throw new Error("Missing page marker");
      await step("Wait for invoice rows", () =>
        page.getByRole("cell", { name: number, exact: true }).waitFor(),
      );
    }
    return invoices;
  },

  async download({ step, fetchFile }, invoice) {
    return step("Download invoice PDF", async () => {
      const pdf = invoice.data;
      if (
        typeof pdf !== "string" ||
        !/^https:\/\/pay\.stripe\.com\/invoice\/[^/?#]+\/[^/?#]+\/pdf(?:\?|$)/.test(pdf)
      ) {
        throw new Error("Missing or unexpected Stripe invoice PDF link");
      }
      const file = await fetchFile(pdf);
      if (file.status !== 200 || new TextDecoder().decode(file.bytes.subarray(0, 5)) !== "%PDF-") {
        throw new Error(`Expected an invoice PDF (HTTP ${file.status})`);
      }
      return { bytes: file.bytes, filename: `openai-${invoice.id}.pdf` };
    });
  },
});
