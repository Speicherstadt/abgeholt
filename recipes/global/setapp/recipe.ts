/**
 * Setapp: receipts of the membership from Purchases › Setapp membership › Receipts. The page loads them from the
 * internal API `user-api.setapp.com/v1/invoices` with the access token of the NextAuth session
 * (`/api/auth/session`). Each receipt is a Paddle invoice page (my.paddle.com/receipt/…) without a PDF variant,
 * so the recipe prints it to PDF.
 */
import type { APIRequestContext, Page } from "playwright";
import { defineBrowserRecipe } from "../../../src/recipe/contract.ts";

const ACCOUNT = "https://account.setapp.com";
const USER_API = "https://user-api.setapp.com/v1";

interface SetappInvoice {
  id: string;
  /** Seconds since 1970 */
  payment_date: number;
  /** Gross amount in the currency, e.g. 11.89 */
  amount: number;
  currency: string;
  status: string;
}

/** Access token of the signed-in session; `null` without a session */
async function accessToken(request: APIRequestContext): Promise<string | null> {
  const response = await request.get(`${ACCOUNT}/api/auth/session`);
  if (!response.ok()) return null;
  const session = (await response.json().catch(() => null)) as { accessToken?: string } | null;
  return session?.accessToken ?? null;
}

async function requireToken(request: APIRequestContext): Promise<string> {
  const token = await accessToken(request);
  if (!token) throw new Error("Not signed in to Setapp: please log in again");
  return token;
}

/** Closes the cookie banner if it covers the page (rejects all optional cookies) */
async function rejectCookies(page: Page) {
  const reject = page.getByRole("button", { name: "Reject all" });
  if (await reject.isVisible().catch(() => false)) await reject.click();
}

export default defineBrowserRecipe({
  id: "setapp",
  name: "Setapp",
  version: "1.0.0",
  loginUrl: `${ACCOUNT}/signin`,
  hosts: ["account.setapp.com", "user-api.setapp.com", "my.paddle.com"],

  async isLoggedIn({ context }) {
    // Without a session the endpoint answers `null`
    return (await accessToken(context.request)) !== null;
  },

  async login({ page, step, mail }, { username }) {
    await step("Open login page", async () => {
      await page.goto(`${ACCOUNT}/signin`);
      await rejectCookies(page);
    });
    await step("Enter email", async () => {
      await page
        .getByRole("textbox", { name: /email/i })
        .or(page.getByPlaceholder(/email/i))
        .first()
        .fill(username);
      await page.getByRole("button", { name: "Continue", exact: true }).click();
    });
    // Setapp sends a one-time code by email; a captcha instead ends the automatic login
    const codeBox = page.getByRole("textbox").first();
    await step("Wait for code entry", async () => {
      await page
        .waitForFunction(
          (email) => {
            const inputs = [...document.querySelectorAll("input")].filter(
              (i) => i.offsetParent !== null && i.type !== "checkbox" && i.type !== "hidden",
            );
            return inputs.length > 0 && !inputs.some((i) => i.value === email);
          },
          username,
          { timeout: 20_000 },
        )
        .catch(() => {
          throw new Error(
            "Setapp did not ask for a code (captcha?): please log in in the login window",
          );
        });
    });
    const code = await mail.code({
      from: "service.setapp.com",
      label: "Sign-in code from Setapp's email",
    });
    await step("Enter code", async () => {
      // One field or one field per digit: typing fills both
      await codeBox.click();
      await page.keyboard.type(code, { delay: 50 });
      const submit = page.getByRole("button", { name: /^(Continue|Sign in|Verify|Log in)$/ });
      await page
        .waitForURL((url) => !url.pathname.endsWith("/signin"), { timeout: 10_000 })
        .catch(async () => {
          if (await submit.isVisible().catch(() => false)) await submit.click();
          await page.waitForURL((url) => !url.pathname.endsWith("/signin"), { timeout: 20_000 });
        });
    });
    if (!(await accessToken(page.context().request))) {
      throw new Error("Setapp login failed: please log in in the login window");
    }
  },

  async listInvoices({ context, step, log }) {
    const token = await step("Read session", () => requireToken(context.request));
    const list = await step("Read receipts", async () => {
      // Without `accept: application/json` the API answers without `data`
      const response = await context.request.get(`${USER_API}/invoices`, {
        headers: { authorization: `Bearer ${token}`, accept: "application/json" },
      });
      if (!response.ok()) throw new Error(`Receipts: HTTP ${response.status()}`);
      const json = (await response.json()) as { data?: SetappInvoice[] };
      if (!Array.isArray(json.data)) throw new Error("Receipts: unexpected answer");
      return json.data;
    });
    const invoices = list
      .filter((i) => i.status === "paid")
      .map((i) => ({
        id: i.id,
        date: new Date(i.payment_date * 1000).toISOString().slice(0, 10),
        total: Math.round(i.amount * 100),
        currency: i.currency.toUpperCase(),
        title: "Setapp membership",
      }));
    log(`${invoices.length} receipts`);
    return invoices;
  },

  async download({ page, context, step }, invoice) {
    const token = await step("Read session", () => requireToken(context.request));
    await step("Open receipt", async () => {
      // Redirects to the invoice page at Paddle
      await page.goto(
        `${USER_API}/invoices/${encodeURIComponent(invoice.id)}/download?token=${token}`,
        { waitUntil: "networkidle" },
      );
      if (new URL(page.url()).host !== "my.paddle.com") {
        throw new Error(`Receipt did not open at Paddle (${new URL(page.url()).host})`);
      }
      await page.getByRole("heading", { name: /^Order #/ }).waitFor({ timeout: 20_000 });
    });
    return step("Print receipt as PDF", async () => {
      await page.emulateMedia({ media: "print" });
      // page.pdf() only works headless; Abgeholt fetches headless
      const pdf = await page.pdf({ format: "A4", printBackground: true });
      await page.emulateMedia({ media: null });
      return { bytes: new Uint8Array(pdf), filename: `setapp-${invoice.date}.pdf` };
    });
  },
});
