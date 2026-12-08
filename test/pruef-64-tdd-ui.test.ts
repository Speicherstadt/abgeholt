/**
 * Prüfung #64 in der Oberfläche (unabhängiges TDD-Review): die Haken „Konten je Ziel“ in der Kontenliste
 * (dreistufiger Haken oben, Haken je Konto, Rückfrage mit Anzahl), der Dialog „Ziel hinzufügen“ ohne Haken und die
 * Anzeige „Kein Konto ausgewählt“ auf der Seite Weitergabe. Echte Oberfläche (im Test gebaut), echter Server,
 * Chromium von Playwright. Alle Ziele erfunden (.example).
 */
import { Database } from "bun:sqlite";
import { join } from "node:path";
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.ts";
import { testDir } from "./helpers.ts";
import { buildUi } from "./ui-build.ts";

describe("Konten je Ziel in der Oberfläche (#64)", () => {
  let uiDir: string;
  let removeUi: () => Promise<void>;
  let dataDir: string;
  let app: Awaited<ReturnType<typeof createApp>>;
  let server: ReturnType<typeof Bun.serve>;
  let browser: Browser;
  let cleanup: () => Promise<void>;

  beforeAll(async () => {
    const t = await testDir("pruef-64-ui-dist");
    removeUi = t.cleanup;
    uiDir = `${t.dir}/dist`;
    await buildUi(uiDir);
  }, 120_000);

  afterAll(async () => {
    await removeUi();
  });

  beforeEach(async () => {
    const t = await testDir("pruef-64-ui");
    cleanup = t.cleanup;
    dataDir = t.dir;
    app = await createApp({ dataDir, recipesDir: "recipes", uiDir, deliveryIntervalMs: 0 });
    server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: app.app.fetch });
    browser = await chromium.launch();
  });

  afterEach(async () => {
    await browser.close();
    server.stop(true);
    await app.close();
    await cleanup();
  });

  const account = async (name: string) =>
    (await app.service.createAccount({ recipeId: "cloudflare", name })).id;

  const target = (name: string, accounts?: "all" | string[]) =>
    app.service.createWebhook({
      name,
      url: "https://ziel.example/upload",
      ...(accounts ? { accounts } : {}),
    });

  const selectionOf = async (id: string) => (await app.service.getWebhook(id)).accounts;

  async function open(hash: string, viewport = { width: 1400, height: 900 }): Promise<Page> {
    const context = await browser.newContext({ locale: "de-DE", viewport });
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${server.port}/#${hash}`);
    return page;
  }

  /** Zustand eines Kästchens: voll, Strich oder leer */
  const tri = (page: Page, name: string) =>
    page
      .getByRole("checkbox", { name, exact: true })
      .evaluate((el: HTMLInputElement) =>
        el.indeterminate ? "some" : el.checked ? "all" : "none",
      );

  /** Offene und zugestellte Zustellungen direkt in der Datenbank, wie sie ein Abruf hinterlässt */
  function seedDeliveries(webhookId: string, accountId: string, statuses: string[]) {
    const db = new Database(join(dataDir, "abgeholt.db"), { strict: true });
    statuses.forEach((status, i) => {
      db.run(
        `INSERT INTO invoices (id, recipe_id, account_id, invoice_id, date, kind, path, sha256, size)
         VALUES ('inv-${i}', 'cloudflare', '${accountId}', 'R-${i}', '2026-11-0${i + 1}', 'pdf', 'x.pdf', 'h${i}', 1)`,
      );
      db.run(
        `INSERT INTO deliveries (id, webhook_id, invoice_id, status, attempts, next_attempt_at)
         VALUES ('d-${i}', '${webhookId}', 'inv-${i}', '${status}', 1, '2099-01-01T00:00:00.000Z')`,
      );
    });
    db.close();
  }

  function deliveryStatuses(webhookId: string) {
    const db = new Database(join(dataDir, "abgeholt.db"), { strict: true });
    const rows = db
      .query("SELECT status FROM deliveries WHERE webhook_id = ? ORDER BY status")
      .all(webhookId) as { status: string }[];
    db.close();
    return rows.map((r) => r.status);
  }

  it("Haken oben: voll wird leer, leer wird voll; ein Konto aus voll abgewählt ergibt den Strich; alle einzeln angehakt wieder voll", async () => {
    const a = await account("Konto A");
    const b = await account("Konto B");
    const c = await account("Konto C");
    const hook = await target("Ziel");
    const page = await open("accounts");
    const head = "Alle Konten an „Ziel“";
    await expect.poll(() => tri(page, head)).toBe("all");

    // voll → leer
    await page.getByRole("checkbox", { name: head, exact: true }).click();
    await expect.poll(() => selectionOf(hook.id)).toEqual([]);
    await expect.poll(() => tri(page, head)).toBe("none");
    // leer → voll
    await page.getByRole("checkbox", { name: head, exact: true }).click();
    await expect.poll(() => selectionOf(hook.id)).toBe("all");
    await expect.poll(() => tri(page, head)).toBe("all");

    // Ein Konto aus voll abwählen → Strich, die übrigen bleiben
    await page.getByRole("checkbox", { name: "„Konto B“ an „Ziel“", exact: true }).click();
    await expect.poll(() => selectionOf(hook.id)).toEqual([a, c].sort());
    await expect.poll(() => tri(page, head)).toBe("some");
    expect(await tri(page, "„Konto A“ an „Ziel“")).toBe("all");
    expect(await tri(page, "„Konto B“ an „Ziel“")).toBe("none");

    // Strich → voll
    await page.getByRole("checkbox", { name: head, exact: true }).click();
    await expect.poll(() => selectionOf(hook.id)).toBe("all");

    // Wieder Strich, dann alle einzeln angehakt → voll
    await page.getByRole("checkbox", { name: "„Konto B“ an „Ziel“", exact: true }).click();
    await expect.poll(() => tri(page, head)).toBe("some");
    await page.getByRole("checkbox", { name: "„Konto B“ an „Ziel“", exact: true }).click();
    await expect.poll(() => selectionOf(hook.id)).toBe("all");
    await expect.poll(() => tri(page, head)).toBe("all");
    expect(b).toBeTruthy();
  });

  it("Abwählen mit offenen Zustellungen fragt mit der Anzahl; Abbrechen ändert nichts, Verwerfen entfernt nur die offenen", async () => {
    const a = await account("Konto A");
    const b = await account("Konto B");
    const hook = await target("Ziel", [a, b]);
    seedDeliveries(hook.id, a, ["pending", "failed", "sent"]);
    const page = await open("accounts");
    const cell = page.getByRole("checkbox", { name: "„Konto A“ an „Ziel“", exact: true });
    await expect.poll(() => tri(page, "„Konto A“ an „Ziel“")).toBe("all");

    await cell.click();
    const dialog = page.getByRole("dialog");
    await expect.poll(() => dialog.textContent()).toContain("2 Rechnungen warten");
    await dialog.getByRole("button", { name: "Abbrechen" }).click();
    await expect.poll(() => dialog.count()).toBe(0);
    expect(await selectionOf(hook.id)).toEqual([a, b].sort());
    expect(deliveryStatuses(hook.id)).toEqual(["failed", "pending", "sent"]);
    expect(await tri(page, "„Konto A“ an „Ziel“")).toBe("all");

    await cell.click();
    await page.getByRole("dialog").getByRole("button", { name: "Verwerfen" }).click();
    await expect.poll(() => selectionOf(hook.id)).toEqual([b]);
    expect(deliveryStatuses(hook.id)).toEqual(["sent"]);
    await expect.poll(() => tri(page, "„Konto A“ an „Ziel“")).toBe("none");
  });

  it("Haken oben bei voll mit offenen Zustellungen fragt ebenfalls nach, bevor er leert", async () => {
    const a = await account("Konto A");
    const hook = await target("Ziel");
    seedDeliveries(hook.id, a, ["failed"]);
    const page = await open("accounts");
    const head = "Alle Konten an „Ziel“";
    await expect.poll(() => tri(page, head)).toBe("all");
    await page.getByRole("checkbox", { name: head, exact: true }).click();
    await expect.poll(() => page.getByRole("dialog").textContent()).toContain("Eine Rechnung");
    await page.getByRole("dialog").getByRole("button", { name: "Abbrechen" }).click();
    expect(await selectionOf(hook.id)).toBe("all");
    expect(deliveryStatuses(hook.id)).toEqual(["failed"]);
  });

  it("Dialog „Ziel hinzufügen“: Haken „alle“ ist voll; ohne Haken lässt sich nicht speichern", async () => {
    await account("Konto A");
    const page = await open("forwarding");
    await page.getByRole("button", { name: "Ziel hinzufügen" }).click();
    await page.getByRole("button", { name: /Anderes Ziel \(Webhook\)/ }).click();
    const dialog = page.getByRole("dialog");
    const all = dialog.getByRole("checkbox", { name: "Alle Konten, auch künftige" });
    await expect.poll(() => all.isChecked()).toBe(true);
    const save = dialog.getByRole("button", { name: "Speichern" });
    expect(await save.isEnabled()).toBe(true);
    await all.click();
    await expect.poll(() => save.isDisabled()).toBe(true);
    // Einzelnes Konto angehakt: wieder speicherbar
    await dialog.getByRole("checkbox", { name: "Konto A" }).click();
    await expect.poll(() => save.isEnabled()).toBe(true);
  });

  it("Handy: „Alle Konten an dieses Ziel“ mit drei Zuständen und „Geht an“ je Konto speichern wie am Computer", async () => {
    const a = await account("Konto A");
    await account("Konto B");
    const hook = await target("Ziel");
    const page = await open("accounts", { width: 375, height: 812 });
    const head = "Alle Konten an „Ziel“";
    await expect.poll(() => tri(page, head)).toBe("all");
    await page.getByRole("checkbox", { name: head, exact: true }).click();
    await expect.poll(() => selectionOf(hook.id)).toEqual([]);
    await expect.poll(() => tri(page, head)).toBe("none");
    // „Geht an“ unter Konto A: das Kästchen für „Ziel“
    const rowA = page.getByRole("listitem").filter({ hasText: "Konto A" });
    await rowA.getByRole("checkbox", { name: /Ziel/ }).click();
    await expect.poll(() => selectionOf(hook.id)).toEqual([a]);
    await expect.poll(() => rowA.getByRole("checkbox", { name: /Ziel/ }).isChecked()).toBe(true);
    await expect.poll(() => tri(page, head)).toBe("some");
  });

  it("Ziel ohne Konto: Weitergabe zeigt „Kein Konto ausgewählt“, die Fußzeile der Kontenliste „kein Konto“", async () => {
    const a = await account("Konto A");
    await target("Leer", []);
    await target("NurA", [a]);
    const page = await open("forwarding");
    await expect.poll(() => page.getByText("Konten: Kein Konto ausgewählt").count()).toBe(1);
    await expect.poll(() => page.getByText("Konten: Konto A").count()).toBe(1);
    await page.evaluate(() => {
      location.hash = "#accounts";
    });
    await expect.poll(() => page.getByText("Ziel bekommt").count()).toBe(1);
    await expect
      .poll(() => page.getByText("kein Konto", { exact: true }).filter({ visible: true }).count())
      .toBe(1);
    await expect
      .poll(() => page.getByText("1 Konto", { exact: true }).filter({ visible: true }).count())
      .toBe(1);
  });
});
