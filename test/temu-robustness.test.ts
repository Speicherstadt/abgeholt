/**
 * Rezept temu-de: ungültige Adressen übergehen, den Mithörer nach dem Laden entfernen, eine nicht erkannte
 * Bestellliste eigens melden. Dazu, wie die App die README des Rezepts zeigt.
 */
import { readFile } from "node:fs/promises";
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { loadOrders } from "../recipes/de/temu/recipe.ts";
import { fakeOrder, fetchInvoices, list, openFakeOrders, sn } from "./temu-fake.ts";

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});

describe("Rezept temu-de: ungültige Adressen werden übergangen", () => {
  /** Adressen, die Chromium kennt, `new URL` aber ablehnt */
  const invalid = {
    "ungültigem Punycode": "https://xn--a.tracker.example/pixel",
    "ungültigem Punycode unter temu.com":
      "https://xn--zz.temu.com/api/bg/aristotle/user_order_list",
    "kodiertem Leerzeichen im Host": "https://ad%20s.tracker.example/pixel",
  };

  type Listener = (response: unknown) => Promise<void>;

  it.each(Object.entries(invalid))("eine Antwort von einer Adresse mit %s", async (_kind, url) => {
    const page = await openFakeOrders(browser, {
      responses: { "1": list([fakeOrder(1), fakeOrder(2)], false) },
      onLoad: ["1"],
    });
    const fetching = fetchInvoices(page);
    // Den Mithörer direkt aufrufen: So braucht der Test die Adresse nicht zu laden
    const [listener] = (page as unknown as { listeners(event: string): Listener[] }).listeners(
      "response",
    );
    await expect(listener!({ url: () => url })).resolves.toBeUndefined();
    expect((await fetching).ids).toEqual(sn(1, 2));
    await page.close();
  });
});

describe("Rezept temu-de: nach dem Lesen der Liste hört das Rezept nicht weiter mit", () => {
  const listeners = (page: Page) =>
    (page as unknown as { listenerCount(event: string): number }).listenerCount("response");

  it.each([
    ["nach Erfolg", false],
    ["nach einem Fehler", true],
  ])("auch %s ist der Mithörer wieder weg", async (_kind, hasNext) => {
    const page = await openFakeOrders(browser, {
      responses: { "1": list([fakeOrder(1)], hasNext) },
      onLoad: ["1"],
    });
    const before = listeners(page);
    await loadOrders(page, "2020-01-01", { waitMs: 1_000 }).catch(() => {});
    expect(listeners(page)).toBe(before);
    await page.close();
  });
});

describe("Rezept temu-de: eine nicht erkannte Bestellliste heißt nicht „Anmeldung abgelaufen“", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const unrecognized = /Temu antwortet, aber das Rezept erkennt die Bestellliste nicht/;

  it("eine Zeit in Millisekunden auf der ersten Seite, sonst meldet sich der Nutzer vergeblich neu an", async () => {
    const ms = { ...fakeOrder(2), parent_order_time: fakeOrder(2).parent_order_time * 1000 };
    const page = await openFakeOrders(browser, {
      responses: { "1": list([fakeOrder(1), ms, fakeOrder(3)], false) },
      onLoad: ["1"],
    });
    await expect(loadOrders(page, "2020-01-01")).rejects.toThrow(unrecognized);
    await page.close();
  });

  it("eine Rechneruhr, die drei Tage nachgeht, sonst sucht der Nutzer den Fehler bei der Anmeldung", async () => {
    const fresh = { ...fakeOrder(0), parent_order_time: Math.floor(Date.now() / 1000) - 3_600 };
    const page = await openFakeOrders(browser, {
      responses: { "1": list([fresh, fakeOrder(1)], false) },
      onLoad: ["1"],
    });
    const now = Date.now;
    vi.spyOn(Date, "now").mockImplementation(() => now() - 3 * 86_400_000);
    await expect(loadOrders(page, "2020-01-01")).rejects.toThrow(unrecognized);
    await page.close();
  });

  it.each([
    ["eine gültige, aber leere Liste", ["leer"]],
    ["eine leere Liste nach einer verworfenen Antwort", ["fremd", "leer"]],
  ])(
    "%s ist ein Konto ohne Bestellungen, nicht eine unbekannte Bestellliste",
    async (_kind, onLoad) => {
      const page = await openFakeOrders(browser, {
        responses: { leer: list([], false), fremd: { body: JSON.stringify({ success: true }) } },
        onLoad,
      });
      await expect(loadOrders(page, "2020-01-01")).rejects.toThrow(/Temu zeigt keine Bestellungen/);
      await page.close();
    },
  );

  it("ohne jede Antwort der Bestellliste bleibt es bei Anmeldung oder Prüfung durch Temu", async () => {
    const page = await openFakeOrders(browser, { responses: {}, onLoad: [] });
    await expect(loadOrders(page, "2020-01-01")).rejects.toThrow(/Anmeldung abgelaufen/);
    await page.close();
  });
});

describe("Rezept temu-de: README in der App", () => {
  it("hat keine eingerückten Listenpunkte, sonst zeigt die App sie als einen Fließtext", async () => {
    const readme = await readFile("recipes/de/temu/README.md", "utf8");
    expect(readme.split("\n").filter((line) => /^\s+- /.test(line))).toEqual([]);
  });
});
