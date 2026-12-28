/**
 * ChatGPT (chatgpt.com): subscription invoices from Settings › Billing. The page reads them from the internal API
 * `/backend-api/payments/transaction-history` (cursor paging) with the access token of the session; the PDF is
 * hosted by Stripe, OpenAI's payment provider.
 */
import type { Page } from "playwright";
import { defineBrowserRecipe, LoginRequiredError } from "../../../src/recipe/contract.ts";

const HOME = "https://chatgpt.com/";
const PAGE_SIZE = 10;

interface Transaction {
  type: string;
  id: string;
  created_at: string;
  amount: number;
  currency: string;
  status: string;
  invoice_url: string | null;
}

interface History {
  transactions: Transaction[];
  next_cursor: string | null;
}

/** Opens ChatGPT and waits until Cloudflare's check, which runs by itself, is through. */
async function openHome(page: Page) {
  await page.goto(HOME);
  for (const _ of Array.from({ length: 45 })) {
    const title = await page.title().catch(() => "");
    if (title && !/just a moment|einen moment/i.test(title)) return;
    await page.waitForTimeout(1000);
  }
  throw new Error("chatgpt.com does not load (Cloudflare check is stuck)");
}

/** Access token of the session, or null without a login. It stays in memory and is never logged. */
async function accessToken(page: Page): Promise<string | null> {
  return page.evaluate(async () => {
    const response = await fetch("/api/auth/session");
    if (!response.ok) return null;
    const session = (await response.json()) as { accessToken?: string } | null;
    return session?.accessToken ?? null;
  });
}

async function readJson<T>(page: Page, token: string, path: string): Promise<T> {
  const result = await page.evaluate(
    async ([url, bearer]) => {
      const response = await fetch(url, { headers: { Authorization: `Bearer ${bearer}` } });
      return { status: response.status, body: response.ok ? await response.json() : null };
    },
    [path, token] as const,
  );
  if (result.status === 401) throw new LoginRequiredError("Session expired");
  if (!result.body) throw new Error(`${path.split("?")[0]}: HTTP ${result.status}`);
  return result.body as T;
}

/** Stripe's page for an invoice (invoice.stripe.com/i/…) has the PDF at pay.stripe.com/invoice/…/pdf. */
function pdfUrl(invoiceUrl: string): string {
  const url = new URL(invoiceUrl);
  const match = /^\/i\/([^/]+)\/([^/]+)$/.exec(url.pathname);
  if (url.hostname !== "invoice.stripe.com" || !match) throw new Error("Unknown invoice link");
  return `https://pay.stripe.com/invoice/${match[1]}/${match[2]}/pdf?s=ap`;
}

function toInvoice(t: Transaction) {
  if (!t.id || typeof t.amount !== "number" || !t.currency || !t.invoice_url) {
    throw new Error("Invoice without ID, amount or link");
  }
  return {
    id: t.id,
    date: t.created_at.slice(0, 10),
    total: t.amount,
    currency: t.currency.toUpperCase(),
    title: "ChatGPT subscription",
    data: { pdf: pdfUrl(t.invoice_url) },
  };
}

/** Adds the paid invoices of one page from `since` on; `paged`: not the account's first page. */
function collect(
  invoices: Map<string, ReturnType<typeof toInvoice>>,
  list: Transaction[],
  since: string,
  paged: boolean,
) {
  for (const t of list) {
    if (!/^\d{4}-\d\d-\d\dT/.test(t.created_at ?? "")) throw new Error("Entry without a date");
    if (t.created_at.slice(0, 10) < since) continue;
    if (!t.type) throw new Error("Entry without a type");
    if (t.type !== "invoice") continue;
    if (!t.status) throw new Error("Invoice without a status");
    if (t.status !== "paid") continue;
    if (paged && invoices.has(t.id)) throw new Error("Paging repeats the same invoices");
    invoices.set(t.id, toInvoice(t));
  }
}

export default defineBrowserRecipe({
  id: "chatgpt",
  name: "ChatGPT",
  version: "1.0.0",
  loginUrl: "https://chatgpt.com/auth/login",
  hosts: ["chatgpt.com", "auth.openai.com", "pay.stripe.com"],

  async isLoggedIn({ page }) {
    if (new URL(page.url()).hostname !== "chatgpt.com") await openHome(page);
    return (await accessToken(page)) !== null;
  },

  async listInvoices({ page, step, log }, { since }) {
    await step("Open ChatGPT", () => openHome(page));
    const token = await step("Read session", async () => {
      const value = await accessToken(page);
      if (!value) throw new LoginRequiredError("Not logged in");
      return value;
    });
    const accounts = await step("Read accounts", async () => {
      const path = "/backend-api/accounts/check/v4-2023-04-27";
      const { account_ordering } = await readJson<{ account_ordering?: string[] }>(
        page,
        token,
        path,
      );
      if (!account_ordering?.length) throw new Error("No account found");
      return account_ordering;
    });
    const invoices = new Map<string, ReturnType<typeof toInvoice>>();
    const readFrom = async (account: string, cursor: string | null, pageNo: number) => {
      const history = await step("Read transaction history", () => {
        if (pageNo > 50) throw new Error("More than 50 pages of invoices");
        const query = new URLSearchParams({ account_id: account, limit: String(PAGE_SIZE) });
        if (cursor) query.set("cursor", cursor);
        return readJson<History>(page, token, `/backend-api/payments/transaction-history?${query}`);
      });
      const list = history.transactions;
      if (!Array.isArray(list)) throw new Error("Transaction history is missing");
      await step("Check transaction history", () =>
        collect(invoices, list, since, cursor !== null),
      );
      const next = history.next_cursor;
      const reachesSince = list.some((t) => t.created_at.slice(0, 10) >= since);
      if (next && reachesSince) await readFrom(account, next, pageNo + 1);
    };
    for (const account of accounts) await readFrom(account, null, 1);
    log(`${invoices.size} invoices in ${accounts.length} accounts`);
    return [...invoices.values()];
  },

  async download({ step, fetchFile }, invoice) {
    const { pdf } = invoice.data as { pdf: string };
    const file = await step("Load invoice from Stripe", () => fetchFile(pdf));
    const head = new TextDecoder().decode(file.bytes.subarray(0, 5));
    if (file.status !== 200 || !head.startsWith("%PDF")) {
      throw new Error(`Invoice: HTTP ${file.status}, not a PDF`);
    }
    return { bytes: file.bytes, filename: `chatgpt-${invoice.date}.pdf` };
  },
});
