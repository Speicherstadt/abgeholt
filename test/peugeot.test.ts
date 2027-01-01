/**
 * Rezept peugeot ohne Portal: Umwandlung der Liste aus `SAMS_LCC009_MyInvoices.getMyInvoices`, Antworten des
 * Aura-Frameworks und das PDF aus `getInvoicePDF`. Alle Werte sind erfunden.
 */
import type { APIRequestContext, BrowserContext, Page } from "playwright";
import { describe, expect, it } from "vitest";
import recipe, {
  AURA_ERROR,
  auraReturnValue,
  callInvoiceAction,
  isAccountPage,
  type PeugeotInvoice,
  parseAmount,
  parseDate,
  pdfFromBase64,
  toInvoices,
} from "../recipes/global/peugeot/recipe.ts";
import type { BrowserContextForRecipe } from "../src/recipe/contract.ts";

const SINCE = "2020-01-01";

const invoice = (over: Partial<PeugeotInvoice> = {}): PeugeotInvoice => ({
  invoicenumber: "N°00000001",
  invoicedate: "10.11.2026",
  totalInteger: "€12",
  totalDecimal: ".00",
  zuoraId: "0".repeat(32),
  ...over,
});

describe("Rezept peugeot: Liste", () => {
  it("wandelt eine Rechnung in Nummer, Datum und Cent", () => {
    expect(toInvoices([invoice()], SINCE)).toEqual([
      {
        id: "00000001",
        date: "2026-11-10",
        total: 1200,
        title: "Peugeot invoice 00000001",
        data: { zuoraId: "0".repeat(32) },
      },
    ]);
  });

  it("liest Datum mit Punkt oder Schrägstrich, Tag zuerst", () => {
    expect(parseDate("10.11.2026")).toBe("2026-11-10");
    expect(parseDate("1/2/2026")).toBe("2026-02-01");
    expect(parseDate("31.02.2026")).toBeNull();
    expect(parseDate("10. 11. 2026")).toBe("2026-11-10");
    expect(parseDate("2026. 11. 10.")).toBe("2026-11-10");
    expect(parseDate("2026-11-10")).toBeNull();
    expect(parseDate(undefined)).toBeNull();
  });

  it("liest Beträge mit Tausenderpunkt, Komma und Währung", () => {
    expect(parseAmount("€1.234", ",56")).toEqual({ total: 123456, currency: "EUR" });
    expect(parseAmount("12 €", "")).toEqual({ total: 1200, currency: "EUR" });
    expect(parseAmount("£9", ".5")).toEqual({ total: 950, currency: "GBP" });
    expect(parseAmount("CHF 15", ".90")).toEqual({ total: 1590, currency: "CHF" });
    expect(parseAmount("CHF 15", ".-")).toEqual({ total: 1500, currency: "CHF" });
    expect(parseAmount("SEK 129", ",00")).toEqual({ total: 12900, currency: "SEK" });
    expect(parseAmount("129 kr", ",00")?.currency).toBeNull();
    expect(parseAmount("", ".00")).toBeNull();
  });

  it("gibt eine Währung außer Euro mit", () => {
    expect(toInvoices([invoice({ totalInteger: "£10" })], SINCE)[0]?.currency).toBe("GBP");
  });

  it("macht Gutschriften negativ", () => {
    expect(toInvoices([invoice({ totalInteger: "-€12" })], SINCE)[0]?.total).toBe(-1200);
    expect(toInvoices([invoice({ totalInteger: "€-12" })], SINCE)[0]?.total).toBe(-1200);
  });

  it("überspringt Rechnungen vor since", () => {
    expect(toInvoices([invoice()], "2026-11-11")).toEqual([]);
  });

  it("lässt eine ausdrücklich leere Liste leer", () => {
    expect(toInvoices([], SINCE)).toEqual([]);
  });

  it("scheitert an einer Rechnung ohne Datum, auch vor since", () => {
    expect(() => toInvoices([invoice({ invoicedate: "" })], "2030-01-01")).toThrow(/no date/);
  });

  it("scheitert an einer Rechnung im Zeitraum ohne Nummer, Betrag, Währung oder Dokument", () => {
    expect(() => toInvoices([invoice({ invoicenumber: "N°" })], SINCE)).toThrow(/no number/);
    expect(() => toInvoices([invoice({ invoicenumber: undefined })], SINCE)).toThrow(/no number/);
    expect(() => toInvoices([invoice({ totalInteger: "€" })], SINCE)).toThrow(/no amount/);
    expect(() => toInvoices([invoice({ totalInteger: "12" })], SINCE)).toThrow(/unknown currency/);
    expect(() => toInvoices([invoice({ zuoraId: "" })], SINCE)).toThrow(/no document ID/);
  });
});

describe("Rezept peugeot: Aura-Antworten", () => {
  const ok = (id: string, returnValue: unknown) => ({ id, state: "SUCCESS", returnValue });

  it("liefert den Rückgabewert einer erfolgreichen Aktion", () => {
    const body = JSON.stringify({ actions: [ok("6;a", [invoice()])] });
    expect(auraReturnValue(body, "6;a")).toEqual([invoice()]);
    expect(auraReturnValue(`while(1);${body}`, "6;a")).toEqual([invoice()]);
  });

  it("wählt in einer gebündelten Antwort die Aktion mit der eigenen Kennung", () => {
    const body = JSON.stringify({ actions: [ok("5;a", []), ok("6;a", [invoice()])] });
    expect(auraReturnValue(body, "6;a")).toEqual([invoice()]);
    expect(() => auraReturnValue(body, "7;a")).toThrow(/action missing/);
  });

  it("meldet eine abgelaufene Sitzung ohne Inhalt der Antwort", () => {
    const body =
      '*/{"event":{"descriptor":"markup://aura:clientOutOfSync"},"exceptionMessage":"x"}/*ERROR*/';
    expect(() => auraReturnValue(body, "6;a")).toThrow(AURA_ERROR);
  });

  it("scheitert an einer fehlgeschlagenen Aktion und an Unlesbarem", () => {
    expect(() =>
      auraReturnValue(JSON.stringify({ actions: [{ id: "6;a", state: "ERROR" }] }), "6;a"),
    ).toThrow(/action ERROR/);
    expect(() => auraReturnValue("<html>", "6;a")).toThrow(/unexpected answer/);
  });

  it("nimmt als PDF nur Base64, das mit %PDF- beginnt", () => {
    const pdf = Buffer.from("%PDF-1.5\n…").toString("base64");
    expect(new TextDecoder().decode(pdfFromBase64(pdf).slice(0, 5))).toBe("%PDF-");
    expect(() => pdfFromBase64(Buffer.from("<html>").toString("base64"))).toThrow(/not a PDF/);
    expect(() => pdfFromBase64(null)).toThrow(/no PDF/);
  });
});

describe("Rezept peugeot: angemeldet", () => {
  it("erkennt nur Seiten von My account, nicht den Anmeldeweg", () => {
    const at = (path: string) =>
      isAccountPage(new URL(`https://account.services-store.peugeot.com${path}`));
    expect(at("/myaccountpeugeot/s/")).toBe(true);
    expect(at("/myaccountpeugeot/s/my-personal-information")).toBe(true);
    expect(at("/myaccountpeugeot/services/auth/sso/AP_SAMS")).toBe(false);
    expect(at("/myaccountpeugeot/s/login/")).toBe(false);
    expect(at("/myaccountpeugeot/sfsites/x")).toBe(false);
    expect(isAccountPage(new URL("https://id-dcr.peugeot.com/myaccountpeugeot/s/"))).toBe(false);
  });
});

describe("Rezept peugeot: Aura-Aufruf und PDF", () => {
  const HOME = "https://account.services-store.peugeot.com/myaccountpeugeot/s/";
  const PDF = Buffer.from("%PDF-1.5\n…").toString("base64");
  const answer = (returnValue: unknown) =>
    JSON.stringify({ actions: [{ id: "1;a", state: "SUCCESS", returnValue }] });

  type Post = { url: string; form: Record<string, string> };
  function fakeRequest(reply: (post: Post) => { status: number; body: string }) {
    const posts: Post[] = [];
    const request = {
      post: async (url: string, options: { form: Record<string, string> }) => {
        const post = { url, form: options.form };
        posts.push(post);
        const { status, body } = reply(post);
        return { ok: () => status < 400, status: () => status, text: async () => body };
      },
    };
    return { posts, request: request as unknown as APIRequestContext };
  }

  it("schickt Aktion, Parameter und die Sitzungsfelder der Seite", async () => {
    const { posts, request } = fakeRequest(() => ({ status: 200, body: answer(PDF) }));
    const session = {
      context: '{"fwuid":"erfunden"}',
      token: "tok-erfunden",
      pageURI: "/myaccountpeugeot/s/",
    };
    expect(await callInvoiceAction(request, session, "getInvoicePDF", { invoiceID: "z1" })).toBe(
      PDF,
    );
    expect(posts).toHaveLength(1);
    const [post] = posts;
    expect(post!.url).toBe(
      "https://account.services-store.peugeot.com/myaccountpeugeot/s/sfsites/aura?r=1&other.SAMS_LCC009_MyInvoices.getInvoicePDF=1",
    );
    expect(post!.form["aura.token"]).toBe("tok-erfunden");
    expect(post!.form["aura.context"]).toBe('{"fwuid":"erfunden"}');
    expect(post!.form["aura.pageURI"]).toBe("/myaccountpeugeot/s/");
    const message = JSON.parse(post!.form.message!);
    expect(message.actions[0].descriptor).toBe(
      "apex://SAMS_LCC009_MyInvoices/ACTION$getInvoicePDF",
    );
    expect(message.actions[0].params).toEqual({ invoiceID: "z1" });
  });

  it("scheitert an einem HTTP-Fehler", async () => {
    const { request } = fakeRequest(() => ({ status: 500, body: "" }));
    const session = { context: "c", token: "t", pageURI: "/" };
    await expect(callInvoiceAction(request, session, "getMyInvoices", {})).rejects.toThrow(
      /HTTP 500/,
    );
  });

  function fakeBrowser(
    tokens: string[],
    reply: (post: Post) => { status: number; body: string },
    landing: (opened: number) => string = () => HOME,
  ) {
    const { posts, request } = fakeRequest(reply);
    let opened = 0;
    const context = { request } as unknown as BrowserContext;
    const page = {
      goto: async () => {},
      url: () => landing(opened),
      context: () => context,
      waitForRequest: async () => {
        const token = tokens[Math.min(opened, tokens.length - 1)]!;
        opened++;
        return {
          postData: () =>
            new URLSearchParams({
              "aura.context": "c",
              "aura.token": token,
              "aura.pageURI": "/myaccountpeugeot/s/",
            }).toString(),
        };
      },
    } as unknown as Page;
    const ctx = {
      page,
      context,
      step: async <T>(_name: string, fn: () => Promise<T> | T) => fn(),
      log: () => {},
    } as unknown as BrowserContextForRecipe;
    return { posts, ctx, opened: () => opened };
  }

  const ref = { id: "00000001", date: "2026-11-10", data: { zuoraId: "z1" } };

  it("lädt das PDF über die Zuora-Kennung", async () => {
    const { posts, ctx } = fakeBrowser(["t1"], () => ({ status: 200, body: answer(PDF) }));
    const file = await recipe.download(ctx, ref);
    expect(new TextDecoder().decode(file.bytes.slice(0, 5))).toBe("%PDF-");
    expect(file.filename).toBe("peugeot-00000001.pdf");
    expect(JSON.parse(posts[0]!.form.message!).actions[0].params).toEqual({ invoiceID: "z1" });
  });

  it("holt nach abgelaufenem Token einmal frische Felder und wiederholt", async () => {
    const expired = '*/{"event":{"descriptor":"markup://aura:invalidSession"}}/*ERROR*/';
    const { posts, ctx, opened } = fakeBrowser(["alt", "neu"], (post) =>
      post.form["aura.token"] === "neu"
        ? { status: 200, body: answer(PDF) }
        : { status: 200, body: expired },
    );
    const file = await recipe.download(ctx, ref);
    expect(new TextDecoder().decode(file.bytes.slice(0, 5))).toBe("%PDF-");
    expect(posts.map((p) => p.form["aura.token"])).toEqual(["alt", "neu"]);
    expect(opened()).toBe(2);
  });

  // So antwortet das Portal ohne Sitzung: HTTP 200 ohne die Fehlerhülle `*/…/*ERROR*/`
  it.each([
    [
      "ohne Aktion",
      { event: { descriptor: "markup://aura:invalidSession" }, exceptionEvent: true },
    ],
    ["als Gast", { actions: [{ id: "1;a", state: "ERROR", returnValue: null }] }],
  ])(
    "meldet eine beim Download beendete Sitzung als nicht angemeldet (%s)",
    async (_case, body) => {
      const { posts, ctx } = fakeBrowser(
        ["t1"],
        () => ({ status: 200, body: JSON.stringify(body) }),
        (opened) => (opened < 2 ? HOME : "https://id-dcr.peugeot.com/login"),
      );
      await expect(recipe.download(ctx, ref)).rejects.toMatchObject({ name: "LoginRequiredError" });
      expect(posts).toHaveLength(1);
    },
  );

  it("wiederholt bei anderen Fehlern nicht", async () => {
    const { posts, ctx, opened } = fakeBrowser(["alt", "neu"], () => ({
      status: 200,
      body: answer(Buffer.from("<html>").toString("base64")),
    }));
    await expect(recipe.download(ctx, ref)).rejects.toThrow(/not a PDF/);
    expect(posts).toHaveLength(1);
    expect(opened()).toBe(1);
  });

  it("liest die Liste mit dem Token der Seite und wandelt sie um", async () => {
    const { posts, ctx } = fakeBrowser(["t1"], () => ({ status: 200, body: answer([invoice()]) }));
    const list = await recipe.listInvoices(ctx, { since: SINCE } as Parameters<
      typeof recipe.listInvoices
    >[1]);
    expect(list.map((i) => [i.id, i.total])).toEqual([["00000001", 1200]]);
    expect(posts[0]!.url).toContain("other.SAMS_LCC009_MyInvoices.getMyInvoices=1");
    expect(posts[0]!.form["aura.token"]).toBe("t1");
  });

  it("meldet eine Umleitung zur Anmeldung als nicht angemeldet", async () => {
    const { posts, ctx } = fakeBrowser(
      ["t1"],
      () => ({ status: 200, body: answer([]) }),
      () => "https://id-dcr.peugeot.com/login",
    );
    await expect(
      recipe.listInvoices(ctx, { since: SINCE } as Parameters<typeof recipe.listInvoices>[1]),
    ).rejects.toMatchObject({ name: "LoginRequiredError" });
    expect(posts).toEqual([]);
  });
});

describe("Rezept peugeot: Prüfung im Login-Fenster", () => {
  /** Seite, die auf `url` steht; `waitForURL` gelingt nur, wenn `arrives` gesetzt ist */
  function fakePage(url: string, arrives: boolean) {
    const gotos: string[] = [];
    const page = {
      url: () => url,
      goto: async (to: string) => {
        gotos.push(to);
      },
      waitForURL: async () => {
        if (!arrives) throw new Error("timeout");
      },
    } as unknown as Page;
    return { ctx: { page } as unknown as BrowserContextForRecipe, gotos };
  }

  it("startet die Anmeldung nicht neu, solange sie bei der Peugeot-ID läuft", async () => {
    for (const host of ["id-dcr.peugeot.com", "idpcvs.peugeot.com"]) {
      const { ctx, gotos } = fakePage(`https://${host}/am/XUI/`, false);
      expect(await recipe.isLoggedIn(ctx)).toBe(false);
      expect(gotos).toEqual([]);
    }
  });

  it("öffnet sonst die Anmeldung und wartet auf My account", async () => {
    const { ctx, gotos } = fakePage("about:blank", true);
    expect(await recipe.isLoggedIn(ctx)).toBe(true);
    expect(gotos).toEqual([recipe.loginUrl]);
  });
});
