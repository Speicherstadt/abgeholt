/**
 * Anmeldung des Rezepts setapp über MacPaw ID gegen nachgebaute Seiten in einem echten Chromium, ohne Netz. Alle
 * Werte sind erfunden.
 */
import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import recipe from "../recipes/global/setapp/recipe.ts";
import type { Credentials } from "../src/recipe/contract.ts";
import { baseContext, browserContext } from "../src/recipe/execute.ts";
import { type MailMessage, waitForCode } from "../src/recipe/mail-code.ts";

const SETAPP = "https://account.setapp.com";
const MACPAW = "https://id.macpaw.com";
const FOREIGN = "https://sso.example.org";
const PASSWORD = "erfunden-123";
/** Anmeldeweg „Code per E-Mail“: Das Konto hat kein Passwort */
const BY_CODE = { method: "email-code", password: "" } as const;

/** Leitet per Skript weiter: Umgeleitete Anfragen sieht `route` nicht, sie gingen ans echte Portal */
const go = (url: string, ms = 0) =>
  `<script>setTimeout(() => location.replace("${url}"), ${ms})</script>`;

const EMAIL_PAGE = `<input type="email" aria-label="Email">
  <button onclick="location.href='${MACPAW}/sign-in/password'">Continue</button>`;

const CODE_BUTTON = `<button onclick="location.href='${MACPAW}/sign-in/code'">Use sign-in code</button>`;

/** Seite nach der E-Mail; `next` läuft beim Klick auf „Sign in“ */
const passwordPage = (next: string) => `<input type="password">
  <button onclick="sendPassword(document.querySelector('input').value); ${next}">Sign in</button>${CODE_BUTTON}`;

const PASSKEY_PAGE = `<h1>Create a passkey</h1>
  <button data-qa="passkey-setup-skip" onclick="location.href='${SETAPP}/done'">Skip</button>`;

const CODE_PAGE = `<input autocomplete="one-time-code"
  oninput="if (this.value.length === 6) { sendCode(this.value); location.href = '${SETAPP}/done'; }">`;

const PAGES: Record<string, string> = {
  [`${SETAPP}/signin`]: go(`${MACPAW}/sign-in`),
  [`${MACPAW}/sign-in`]: EMAIL_PAGE,
  [`${MACPAW}/sign-in/password`]: passwordPage(`location.href='${MACPAW}/passkey'`),
  [`${MACPAW}/sign-in/code`]: CODE_PAGE,
  [`${MACPAW}/passkey`]: PASSKEY_PAGE,
};

const REJECTED = "document.querySelector('input').setAttribute('aria-invalid', 'true')";

describe.concurrent("Rezept setapp: Anmeldung über MacPaw ID", () => {
  const started: { browser?: Browser } = {};
  beforeAll(async () => {
    started.browser = await chromium.launch();
  });
  afterAll(async () => {
    await started.browser?.close();
  });

  /** Meldet an; angemeldet ist das Konto, sobald der Browser auf `/done` war. `stale`: Setapp liefert davor ein abgelaufenes Token */
  async function signIn({
    method = "password",
    password = PASSWORD,
    pages = {},
    stale = false,
    mails,
  }: {
    method?: Credentials["method"];
    password?: string;
    pages?: Record<string, string>;
    stale?: boolean;
    mails?: MailMessage[];
  }) {
    const context = await started.browser!.newContext({ locale: "en-US" });
    try {
      const page = await context.newPage();
      const visited: string[] = [];
      const passwords: string[] = [];
      const codes: string[] = [];
      await page.exposeFunction("sendPassword", (value: string) => passwords.push(value));
      await page.exposeFunction("sendCode", (value: string) => codes.push(value));
      await context.route("**/*", (route) => {
        const url = new URL(route.request().url());
        const key = url.origin + url.pathname;
        if (route.request().isNavigationRequest()) visited.push(key);
        const body = { ...PAGES, ...pages }[key] ?? "<h1>Setapp</h1>";
        return route.fulfill({
          contentType: "text/html; charset=utf-8",
          body: `<!doctype html>${body}`,
        });
      });
      const token = () => (visited.includes(`${SETAPP}/done`) ? "fresh" : stale ? "stale" : null);
      const answer = (status: number, body: unknown) => ({
        ok: () => status < 400,
        status: () => status,
        json: async () => body,
      });
      // `route` fängt Anfragen über `context.request` nicht ab
      Object.assign(context.request, {
        post: async () => (token() ? answer(200, { accessToken: token() }) : answer(401, {})),
        get: async (_url: string, options: { headers: Record<string, string> }) =>
          options.headers.authorization === "Bearer fresh" ? answer(200, {}) : answer(401, {}),
      });
      const base = baseContext(recipe, {
        secrets: {},
        mailCode: mails
          ? (options, signal) =>
              waitForCode(
                async () => mails,
                { ...options, timeoutMs: 0 },
                { since: new Date(0), signal },
              )
          : undefined,
        askCode: async () => "123456",
      });
      const error = await recipe.login!(browserContext(base, page, context), {
        method,
        username: "erika@example.com",
        password,
      }).then(
        () => null,
        (e: Error) => e.message,
      );
      return { error, passwords, codes };
    } finally {
      await context.close();
    }
  }

  it("meldet mit Passwort an und überspringt den angebotenen Passkey", async () => {
    expect(await signIn({})).toMatchObject({ error: null, passwords: [PASSWORD], codes: [] });
  });

  it("meldet mit dem Weg „Code per E-Mail“ an, ohne ein Passwort zu probieren", async () => {
    expect(await signIn(BY_CODE)).toMatchObject({ error: null, passwords: [], codes: ["123456"] });
  });

  it("meldet ein Konto aus Version 1.1.0, in dem „code“ als Passwort steht, weiter mit Code an", async () => {
    for (const password of ["code", " Code "]) {
      expect(await signIn({ password })).toMatchObject({
        error: null,
        passwords: [],
        codes: ["123456"],
      });
    }
  });

  it("nennt ein abgelehntes Passwort und wechselt nicht still zum Code", async () => {
    const pages = { [`${MACPAW}/sign-in/password`]: passwordPage(REJECTED) };
    const result = await signIn({ pages });
    expect(result).toMatchObject({ passwords: [PASSWORD], codes: [] });
    expect(result.error).toContain("rejected the password");
  });

  it("hält ein verstecktes Passwortfeld nicht für ein Angebot: Code geht, Passwort nicht", async () => {
    const pages = {
      [`${MACPAW}/sign-in/password`]: `<input type="password" hidden>${CODE_BUTTON}`,
    };
    expect(await signIn({ ...BY_CODE, pages })).toMatchObject({
      error: null,
      passwords: [],
      codes: ["123456"],
    });
    const result = await signIn({ pages });
    expect(result).toMatchObject({ passwords: [], codes: [] });
    expect(result.error).toContain("offers no password");
  });

  it("nimmt das Passwort auch, wenn der Knopf für den Code vor dem Passwortfeld erscheint", async () => {
    const pages = {
      [`${MACPAW}/sign-in/password`]: `${CODE_BUTTON}<div hidden>${passwordPage(`location.href='${MACPAW}/passkey'`).replace(CODE_BUTTON, "")}</div>
        <script>setTimeout(() => { document.querySelector("div").hidden = false; }, 1000)</script>`,
    };
    expect(await signIn({ pages })).toMatchObject({
      error: null,
      passwords: [PASSWORD],
      codes: [],
    });
  });

  it("wartet beim Weg „Passwort“ auf ein Passwortfeld, das erst Sekunden nach dem Knopf für den Code erscheint", async () => {
    const pages = {
      [`${MACPAW}/sign-in/password`]: `${CODE_BUTTON}<div hidden>${passwordPage(`location.href='${MACPAW}/passkey'`).replace(CODE_BUTTON, "")}</div>
        <script>setTimeout(() => { document.querySelector("div").hidden = false; }, 5000)</script>`,
    };
    expect(await signIn({ pages })).toMatchObject({ error: null, passwords: [PASSWORD] });
  });

  it("nimmt beim Weg „Passwort“ auch ein Codefeld, das erst Sekunden nach dem Knopf für den Code erscheint", async () => {
    const pages = {
      [`${MACPAW}/sign-in/password`]: `${CODE_BUTTON}<div hidden>${CODE_PAGE}</div>
        <script>setTimeout(() => { document.querySelector("div").hidden = false; }, 5000)</script>`,
    };
    expect(await signIn({ pages })).toMatchObject({
      error: null,
      passwords: [],
      codes: ["123456"],
    });
  });

  it("nennt eine unbekannte E-Mail auch, wenn MacPaw ID erst beim Warten auf das Passwortfeld zur Registrierung wechselt", async () => {
    const pages = {
      [`${MACPAW}/sign-in/password`]: `${CODE_BUTTON}${go(`${MACPAW}/sign-up`, 5000)}`,
      [`${MACPAW}/sign-up`]: "<h1>Create an account</h1>",
    };
    expect((await signIn({ pages })).error).toContain("no account for this email");
  });

  it("meldet neu an, wenn Setapp noch ein abgelaufenes Token liefert, statt fertig zu melden", async () => {
    const pages = { [`${SETAPP}/signin`]: go(`${MACPAW}/sign-in`, 1500) };
    expect(await signIn({ pages, stale: true })).toMatchObject({
      error: null,
      passwords: [PASSWORD],
    });
  });

  it("gibt nichts ein, wenn die Sitzung bei MacPaw ID noch gilt und die Seite von selbst zurückkehrt", async () => {
    const pages = { [`${MACPAW}/sign-in`]: go(`${SETAPP}/done`, 1500) };
    expect(await signIn({ pages })).toMatchObject({ error: null, passwords: [], codes: [] });
  });

  it("nennt nach dem Passwort neue Nutzungsbedingungen als Grund, nicht ein Captcha", async () => {
    const pages = {
      [`${MACPAW}/sign-in/password`]: passwordPage(`location.href='${MACPAW}/oauth/consent'`),
      [`${MACPAW}/oauth/consent`]: "<h1>Terms of Use</h1><button>Accept</button>",
    };
    expect((await signIn({ pages })).error).toContain("accept its terms");
  });

  it("nennt neue Nutzungsbedingungen auch als Grund, wenn sie ohne Eingabe gleich am Anfang erscheinen", async () => {
    const pages = {
      [`${MACPAW}/sign-in`]: go(`${MACPAW}/oauth/consent`),
      [`${MACPAW}/oauth/consent`]: "<h1>Terms of Use</h1><button>Accept</button>",
    };
    expect((await signIn({ pages })).error).toContain("accept its terms");
  });

  it("hält die Meldung eines Captchas nicht für ein abgelehntes Passwort und fordert keinen Code an", async () => {
    const pages = {
      [`${MACPAW}/sign-in/password`]: `${passwordPage("document.querySelector('p').hidden = false")}<p role="alert" hidden>Invalid captcha</p>`,
    };
    const result = await signIn({ pages });
    expect(result.error).toContain("captcha");
    expect(result.codes).toEqual([]);
  });

  it("gibt das Passwort keiner anderen Seite, auf die MacPaw ID umleitet", async () => {
    const pages = {
      [`${MACPAW}/sign-in/password`]: go(`${FOREIGN}/login`),
      [`${FOREIGN}/login`]: passwordPage(""),
    };
    const result = await signIn({ pages });
    expect(result.error).toContain("Not on MacPaw ID but on sso.example.org");
    expect(result.passwords).toEqual([]);
  });

  it("hält eine Captcha-Meldung neben der Beschriftung „Password“ nicht für ein abgelehntes Passwort", async () => {
    const pages = {
      [`${MACPAW}/sign-in/password`]: `<form onsubmit="return false"><label for="p">Password</label>
        ${passwordPage("document.querySelector('p').hidden = false").replace('type="password"', 'type="password" id="p"')}
        <p role="alert" hidden>Invalid captcha</p></form>`,
    };
    const result = await signIn({ pages });
    expect(result.codes).toEqual([]);
    expect(result.error).not.toContain("rejected the password");
    expect(result.error).toContain("captcha");
  });

  it("lehnt optionale Cookies im Banner ab, das MacPaw ID heute zeigt", async () => {
    const pages = {
      [`${MACPAW}/sign-in`]: `<div role="region" aria-label="We value your privacy" style="position:fixed;left:0;right:0;bottom:0">
        <button>Customize</button><button onclick="sendCode('abgelehnt'); this.parentElement.remove()">Reject All</button><button>Accept All</button></div>${EMAIL_PAGE}`,
    };
    expect(await signIn({ pages })).toMatchObject({ error: null, codes: ["abgelehnt"] });
  });

  it.each([
    ["Code per E-Mail", BY_CODE],
    ["Passwort", { password: PASSWORD }],
    ["Passwort „code“", { password: "code" }],
  ])(
    "nimmt den Code, wenn MacPaw ID ihn bei einem Konto ohne Passwort ungefragt schickt (%s)",
    async (_name, account) => {
      const pages = {
        [`${MACPAW}/sign-in/password`]: `<h1>Enter code</h1>${CODE_PAGE}<button>Sign in</button><p>You can request another code in 30 seconds.</p>`,
      };
      expect(await signIn({ pages, ...account })).toMatchObject({
        error: null,
        passwords: [],
        codes: ["123456"],
      });
    },
  );

  it.each([
    ["Code", BY_CODE, CODE_PAGE],
    ["Passwort", { password: PASSWORD }, passwordPage("")],
  ])(
    "gibt bei unbekannter E-Mail nichts in die Registrierung ein (%s)",
    async (_name, account, form) => {
      // MacPaw ID wechselt dann von selbst zur Registrierung und schickt dort einen Code; er legte ein Konto an
      const pages = {
        [`${MACPAW}/sign-in/password`]: go(`${MACPAW}/sign-up`),
        [`${MACPAW}/sign-up`]: `<h1>Create an account</h1>${form}`,
      };
      const result = await signIn({ pages, ...account });
      expect(result).toMatchObject({ passwords: [], codes: [] });
      expect(result.error).toContain("no account for this email");
    },
  );

  it("gibt den Code nicht ein, wenn die Seite erst nach dem Anfordern zur Registrierung wechselt", async () => {
    const pages = {
      [`${MACPAW}/sign-in/code`]: go(`${MACPAW}/sign-up`),
      [`${MACPAW}/sign-up`]: CODE_PAGE,
    };
    const result = await signIn({ pages, ...BY_CODE });
    expect(result.codes).toEqual([]);
    expect(result.error).toContain("no account for this email");
  });

  it("meldet mit Passwort an, auch wenn davor ein verstecktes Feld „code“ im Namen trägt", async () => {
    const form = passwordPage(`location.href='${MACPAW}/passkey'`).replace(
      "querySelector('input')",
      "querySelector('[type=password]')",
    );
    const pages = {
      [`${MACPAW}/sign-in/password`]: `<input type="hidden" name="code_challenge" value="x">${form}`,
    };
    expect(await signIn({ pages })).toMatchObject({ error: null, passwords: [PASSWORD] });
  });

  it("nennt beim Weg „Passwort“ als Grund, dass MacPaw ID keins anbietet", async () => {
    const pages = { [`${MACPAW}/sign-in/password`]: CODE_BUTTON };
    const result = await signIn({ pages });
    expect(result.codes).toEqual([]);
    expect(result.error).toContain('choose "Code by e-mail" at the account');
  });

  it("schickt den Code per Knopf ab, wenn die Seite es nicht selbst tut", async () => {
    const pages = {
      [`${MACPAW}/sign-in/code`]: `<input autocomplete="one-time-code">
        <button onclick="sendCode(document.querySelector('input').value); location.href='${SETAPP}/done'">Sign in</button>`,
    };
    expect(await signIn({ pages, ...BY_CODE })).toMatchObject({
      error: null,
      codes: ["123456"],
    });
  });

  it("erkennt die Ablehnung am Text der Seite", async () => {
    const pages = {
      [`${MACPAW}/sign-in/password`]: `${passwordPage("document.querySelector('p').hidden = false")}<p hidden>Email or password is incorrect. Please try again.</p>`,
    };
    const result = await signIn({ pages });
    expect(result).toMatchObject({ passwords: [PASSWORD], codes: [] });
    expect(result.error).toContain("rejected the password");
  });

  it("fordert auf einer fremden Seite keinen Code an und gibt ihn dort nicht ein", async () => {
    const foreignCode = `<input autocomplete="one-time-code" oninput="sendCode(this.value)">`;
    const first = await signIn({
      ...BY_CODE,
      pages: {
        [`${MACPAW}/sign-in/password`]: go(`${FOREIGN}/login`),
        [`${FOREIGN}/login`]: `<button onclick="location.href='${FOREIGN}/code'">Use sign-in code</button>`,
        [`${FOREIGN}/code`]: foreignCode,
      },
    });
    expect(first.codes).toEqual([]);
    expect(first.error).toContain("Not on MacPaw ID");
    const second = await signIn({
      ...BY_CODE,
      pages: {
        [`${MACPAW}/sign-in/code`]: go(`${FOREIGN}/code`),
        [`${FOREIGN}/code`]: foreignCode,
      },
    });
    expect(second.codes).toEqual([]);
    expect(second.error).toContain("Not on MacPaw ID");
  });

  it("meldet mit Passwort an, wenn MacPaw ID keinen Passkey anbietet", async () => {
    const pages = {
      [`${MACPAW}/sign-in/password`]: passwordPage(`location.href='${SETAPP}/done'`),
    };
    expect(await signIn({ pages })).toMatchObject({
      error: null,
      passwords: [PASSWORD],
      codes: [],
    });
  });

  it("liest den Code nur aus der Code-Mail von MacPaw", async () => {
    const mail = (from: string, subject: string, text: string, minute: number): MailMessage => ({
      from,
      subject,
      text,
      date: new Date(2026, 0, 1, 12, minute),
    });
    const mails = [
      mail("MacPaw <support@macpaw.com>", "Your sign-in code", "654321", 0),
      mail("MacPaw <support@macpaw.com>", "Your receipt", "111111", 1),
      mail("Shop <hallo@example.com>", "Your code", "222222", 2),
    ];
    expect(await signIn({ ...BY_CODE, mails })).toMatchObject({
      error: null,
      codes: ["654321"],
    });
  });
});
