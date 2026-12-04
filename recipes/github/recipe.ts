/**
 * GitHub: Rechnungen (und bei Erstattungen die Quittung) aus der Zahlungshistorie des persönlichen
 * Kontos, Settings › Billing › Payment history. Eine API für Rechnungen gibt es nicht; die
 * Billing-API liefert nur Verbrauchsdaten.
 */
import { defineBrowserRecipe } from "../../src/recipe/contract.ts";

const HISTORY = "https://github.com/account/billing/history";

interface GithubInvoiceData {
  /** Quittung, z. B. /account/receipt/ch_… */
  receiptPath: string;
  /** Rechnung als PDF; bei Erstattungen gibt es keine (404) */
  invoicePath: string | null;
}

export default defineBrowserRecipe({
  id: "github",
  name: "GitHub",
  version: "1.1.0",
  loginUrl: "https://github.com/login",

  async isLoggedIn({ page }) {
    await page.goto(HISTORY);
    // Ohne Sitzung leitet GitHub auf /login?return_to=… um
    return new URL(page.url()).pathname === "/account/billing/history";
  },

  async login({ page, step, hasTotp, totp, ask, mail }, { username, password }) {
    await step("Open login page", () => page.goto("https://github.com/login"));
    await step("Enter credentials", async () => {
      await page.getByRole("textbox", { name: "Username or email address" }).fill(username);
      await page.getByRole("textbox", { name: "Password" }).fill(password);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForLoadState("load");
    });
    const path = () => new URL(page.url()).pathname;
    if (path() === "/session" || path() === "/login") {
      const flash = await page
        .getByRole("alert")
        .first()
        .textContent()
        .catch(() => null);
      throw new Error(flash?.trim() || "Login rejected");
    }

    // Zweiter Faktor: Passkey oder GitHub Mobile lassen sich nicht automatisieren, die
    // Authenticator-App schon; GitHub bietet sie als Alternative unter /sessions/two-factor/app an
    if (path().startsWith("/sessions/two-factor") && path() !== "/sessions/two-factor/app") {
      await step("Choose authenticator app", () =>
        page.goto("https://github.com/sessions/two-factor/app"),
      );
    }
    if (path() === "/sessions/two-factor/app") {
      const code = hasTotp ? totp() : await ask.code("2FA-Code für GitHub (Authenticator-App)");
      await step("Enter 2FA code", async () => {
        await page.getByRole("textbox", { name: /authentication code/i }).fill(code);
        // Bei sechs Ziffern sendet GitHub das Formular meist selbst ab
        await page
          .waitForURL((url) => !url.pathname.startsWith("/sessions/two-factor"), { timeout: 5000 })
          .catch(async () => {
            await page.getByRole("button", { name: "Verify" }).click();
            await page.waitForLoadState("load");
          });
      });
    }
    if (path() === "/sessions/verified-device") {
      // GitHub hat die Mail gerade geschickt: aus dem Postfach lesen, sonst im Dialog fragen
      const code = await mail.code({
        from: "github.com",
        subject: /verify|device|gerät/i,
        label: "Bestätigungscode aus der E-Mail von GitHub",
      });
      await step("Verify device", async () => {
        await page.getByRole("textbox", { name: /verification code/i }).fill(code);
        await page.getByRole("button", { name: "Verify" }).click();
        await page.waitForLoadState("load");
      });
    }
    if (path().startsWith("/sessions/")) {
      throw new Error(
        `Login stuck on ${path()} (captcha or another second factor): please log in in the login window`,
      );
    }
  },

  async listInvoices({ page, step }) {
    await step("Open payment history", () => page.goto(HISTORY));
    const invoices = [];
    for (let pageNo = 1; pageNo <= 50; pageNo++) {
      const rows = await step("Read payments", async () => {
        await page.getByRole("heading", { name: "Payment history" }).waitFor({ timeout: 15_000 });
        return page
          .getByRole("listitem")
          .filter({ has: page.getByRole("link", { name: "Download receipt" }) })
          .evaluateAll((items) =>
            items.map((li) => ({
              date: li.querySelector("time")?.textContent?.trim() ?? "",
              amount: li.querySelector(".amount")?.textContent?.trim() ?? "",
              refund: /refund/i.test(li.querySelector(".status")?.textContent ?? ""),
              receiptPath:
                [...li.querySelectorAll("a")]
                  .map((a) => a.getAttribute("href") ?? "")
                  .find((href) => /^\/account\/receipt\/[^/.]+$/.test(href)) ?? "",
              invoicePath: li.querySelector("invoice-download")?.getAttribute("data-url") ?? null,
            })),
          );
      });
      for (const row of rows) {
        const id = row.receiptPath.split("/").pop() ?? "";
        const amount = row.amount.match(/(-?)\$?(-?)([\d,]+)\.(\d{2})/);
        const cents = amount
          ? (amount[1] || amount[2] ? -1 : 1) *
            (Number(amount[3]!.replace(/,/g, "")) * 100 + Number(amount[4]))
          : undefined;
        invoices.push({
          id,
          date: row.date,
          total: cents,
          currency: "USD",
          title: row.refund ? "GitHub Erstattung" : "GitHub Zahlung",
          data: {
            receiptPath: row.receiptPath,
            invoicePath: row.refund ? null : row.invoicePath,
          } satisfies GithubInvoiceData,
        });
      }
      const next = page.getByRole("link", { name: /^Next/ });
      if (!(await next.isVisible().catch(() => false))) break;
      await step("Next page", async () => {
        await next.click();
        await page.waitForLoadState("load");
      });
    }
    return invoices;
  },

  async download({ step, fetchFile }, invoice) {
    const data = invoice.data as GithubInvoiceData;
    if (data.invoicePath) {
      const file = await step("Download invoice", () => fetchFile(data.invoicePath!));
      if (file.status === 200 && file.contentType.includes("pdf")) {
        return { bytes: file.bytes, filename: `github-rechnung-${invoice.date}.pdf` };
      }
    }
    // Erstattungen (und Zahlungen ohne Rechnung): die Quittung
    const receipt = await step("Download receipt", () => fetchFile(`${data.receiptPath}.pdf`));
    if (receipt.status !== 200) throw new Error(`Receipt: HTTP ${receipt.status}`);
    return { bytes: receipt.bytes, filename: `github-quittung-${invoice.date}.pdf` };
  },
});
