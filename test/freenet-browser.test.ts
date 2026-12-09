/**
 * Rezept freenet-de im echten Chromium gegen eine erfundene Seite von
 * www.freenet.de, die ein Auth0-Token im localStorage ablegt, und erfundene APIs. Alle Werte sind erfunden.
 */
import { type Browser, type BrowserContext, chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import recipe, { type FreenetInvoice } from "../recipes/de/freenet/recipe.ts";
import { RecipeStepError } from "../src/recipe/contract.ts";
import { baseContext, browserContext } from "../src/recipe/execute.ts";

const PDF = "https://api.md.de/v1/invoice/invoices/MC.X0000000001/pdf";

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});

interface Fake {
  invoices: FreenetInvoice[];
  /** Einträge im localStorage: Schlüssel-Mitte und Ablauf in Sekunden ab jetzt */
  tokens: { audience: string; token: string; expiresIn: number }[];
}

async function openFake(
  fake: Fake,
): Promise<{ page: Page; context: BrowserContext; seen: string[] }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  const seen: string[] = [];
  const cors = {
    "access-control-allow-origin": "https://www.freenet.de",
    "access-control-allow-headers": "authorization, content-type, accept",
    "access-control-allow-methods": "GET, POST",
  };
  await context.route("https://graphql.mobilcom-debitel.services/**", async (route) => {
    if (route.request().method() === "OPTIONS")
      return route.fulfill({ status: 204, headers: cors });
    seen.push(route.request().headers().authorization ?? "");
    const body = route.request().postDataJSON() as { query: string };
    const data = body.query.includes("AbgeholtInvoices")
      ? { me: { billingAccounts: [{ invoices: { nodes: fake.invoices } }] } }
      : { me: { id: "x" } };
    return route.fulfill({
      contentType: "application/json",
      headers: cors,
      body: JSON.stringify({ data }),
    });
  });
  await context.route("https://www.freenet.de/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><main>Rechnungen</main><script>
        const now = Math.floor(Date.now() / 1000);
        for (const t of ${JSON.stringify(fake.tokens)}) {
          localStorage.setItem("@@auth0spajs@@::client::" + t.audience + "::openid", JSON.stringify({
            body: { access_token: t.token }, expiresAt: now + t.expiresIn,
          }));
        }
      </script>`,
    }),
  );
  return { page, context, seen };
}

function ctxFor(page: Page, context: BrowserContext) {
  return browserContext(baseContext(recipe, { secrets: {} }), page, context);
}

const good = (over: Partial<FreenetInvoice> = {}): FreenetInvoice => ({
  id: "MC.X0000000001",
  invoiceDate: "2026-12-04T00:00:00.000Z",
  taxIncludedTotal: "7.99",
  documentReferences: [{ type: "Rechnung", url: PDF, contentType: "pdf" }],
  ...over,
});

describe("Rezept freenet-de im Browser: Fehlerbericht nennt den Schritt", () => {
  it("meldet eine Rechnung ohne PDF in einem benannten Schritt, nicht als „unbekannt“", async () => {
    const { page, context } = await openFake({
      invoices: [good({ documentReferences: [] })],
      tokens: [{ audience: "default", token: "tok-default", expiresIn: 1800 }],
    });
    try {
      const error = await recipe.listInvoices(ctxFor(page, context), { since: "2020-01-01" }).then(
        () => null,
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toMatch(/kein PDF/);

      // Ein Fehler außerhalb von step() hieße im Fehlerbericht „unbekannt“
      expect(error).toBeInstanceOf(RecipeStepError);
    } finally {
      await context.close();
    }
  });
});

describe("Rezept freenet-de im Browser: Token", () => {
  it("nutzt das Token der Seite (Audience default), solange es gilt", async () => {
    const { page, context, seen } = await openFake({
      invoices: [good()],
      tokens: [
        { audience: "https://other.example", token: "tok-other", expiresIn: 1800 },
        { audience: "default", token: "tok-default", expiresIn: 1800 },
      ],
    });
    try {
      const list = await recipe.listInvoices(ctxFor(page, context), { since: "2020-01-01" });
      expect(list).toHaveLength(1);
      expect(seen.at(-1)).toBe("Bearer tok-default");
    } finally {
      await context.close();
    }
  });
});

describe("Rezept freenet-de im Browser: Download", () => {
  it("meldet eine fremde PDF-Adresse im Download in einem benannten Schritt", async () => {
    const { page, context } = await openFake({ invoices: [], tokens: [] });
    try {
      const error = await recipe
        .download(ctxFor(page, context), {
          id: "MC.X0000000001",
          date: "2026-12-04",
          data: { pdf: "https://evil.example/x.pdf" },
        })
        .then(
          () => null,
          (e: unknown) => e,
        );
      expect((error as Error).message).toMatch(/unerwartete Adresse/);
      expect(error).toBeInstanceOf(RecipeStepError);
    } finally {
      await context.close();
    }
  });

  it("liefert ein großes PDF Byte für Byte (Base64 aus der Seite)", async () => {
    const { page, context } = await openFake({
      invoices: [],
      tokens: [{ audience: "default", token: "tok-default", expiresIn: 1800 }],
    });
    const bytes = Buffer.alloc(200_000);
    bytes.write("%PDF-1.7\n");
    for (let i = 9; i < bytes.length; i++) bytes[i] = (i * 7919) % 256;
    await context.route("https://api.md.de/**", (route) =>
      route.request().method() === "OPTIONS"
        ? route.fulfill({
            status: 204,
            headers: {
              "access-control-allow-origin": "https://www.freenet.de",
              "access-control-allow-headers": "authorization, accept",
            },
          })
        : route.fulfill({
            contentType: "application/pdf",
            headers: { "access-control-allow-origin": "https://www.freenet.de" },
            body: bytes,
          }),
    );
    try {
      await page.goto("https://www.freenet.de/onlineservice/meine-rechnungen");
      const file = await recipe.download(ctxFor(page, context), {
        id: "MC.X0000000001",
        date: "2026-12-04",
        data: { pdf: PDF },
      });
      expect(Buffer.from(file.bytes).equals(bytes)).toBe(true);
      expect(file.filename).toBe("freenet-MC.X0000000001.pdf");
    } finally {
      await context.close();
    }
  });
});
