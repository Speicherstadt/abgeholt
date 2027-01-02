/**
 * Nächster Schritt in der Kontenliste nach „Anmeldung nötig“: Kann sich das Rezept mit hinterlegten Zugangsdaten
 * selbst anmelden, löst „Erneut abrufen“ den Login aus. Das Login-Fenster bleibt der Schritt, wenn Zugangsdaten
 * oder autoLogin fehlen oder der Login mit Zugangsdaten schon gescheitert ist.
 */
import { describe, expect, it } from "vitest";
import { LOGIN_KEYS } from "../src/server/service/context.ts";
import type { Account, Recipe } from "../src/ui/api.ts";
import { LOGIN_SECRETS, nextStep, secondStep, signInBy } from "../src/ui/pages/next-step.ts";

const STARTED = "2026-12-10T10:00:00.000Z";

const recipe = (over: Partial<Recipe> = {}) =>
  ({
    id: "o2-de",
    kind: "browser",
    loginMethods: [{ method: "password", mode: "auto" }],
    defaultLoginMethod: "password",
    ...over,
  }) as Recipe;

/** Nur Login-Fenster, das Rezept nennt keine Wege */
const windowOnly = () => recipe({ loginMethods: [], defaultLoginMethod: null });

const account = (over: {
  secretNames?: string[];
  errors?: { step: string; message: string }[];
  sessionSavedAt?: string | null;
  credentialMode?: "stored" | "source";
  loginMethod?: Account["loginMethod"];
  secretsUnreadable?: boolean;
  sessionUnreadable?: boolean;
  status?: string;
}) =>
  ({
    id: "a1",
    recipeId: "o2-de",
    secretNames: over.secretNames ?? ["login.username", "login.password"],
    sessionSavedAt: over.sessionSavedAt ?? null,
    credentialMode: over.credentialMode ?? "stored",
    loginMethod: over.loginMethod ?? null,
    secretsUnreadable: over.secretsUnreadable ?? false,
    sessionUnreadable: over.sessionUnreadable ?? false,
    lastRun: {
      status: over.status ?? "login_required",
      startedAt: STARTED,
      errors: over.errors ?? [],
      prompt: null,
    },
  }) as unknown as Account;

describe("nextStep nach „Anmeldung nötig“", () => {
  it("bietet „Erneut abrufen“ an, wenn das Rezept sich mit hinterlegten Zugangsdaten selbst anmeldet", () => {
    expect(nextStep(account({}), recipe())).toBe("retry");
  });

  it("bleibt bei „Anmelden“ ohne Zugangsdaten am Konto", () => {
    expect(nextStep(account({ secretNames: [] }), recipe())).toBe("login");
    expect(nextStep(account({ secretNames: ["login.username"] }), recipe())).toBe("login");
  });

  it("bleibt bei „Anmelden“, wenn das Rezept keinen automatischen Login hat", () => {
    expect(nextStep(account({}), windowOnly())).toBe("login");
  });

  it("bleibt bei „Anmelden“, wenn der Login mit Zugangsdaten schon gescheitert ist", () => {
    const errors = [{ step: "Anmelden", message: "Nach dem Login nicht angemeldet" }];
    expect(nextStep(account({ errors }), recipe())).toBe("login");
  });

  it("bietet „Erneut abrufen“ an, wenn die Sitzung neuer ist als der Abruf, auch ohne Zugangsdaten", () => {
    const later = "2026-12-10T10:05:00.000Z";
    expect(nextStep(account({ secretNames: [], sessionSavedAt: later }), recipe())).toBe("retry");
  });
});

describe("nextStep nach dem Anmeldeweg des Kontos (#144)", () => {
  const several = recipe({
    loginMethods: [
      { method: "password", mode: "auto" },
      { method: "email-code", mode: "auto" },
      { method: "google", mode: "window" },
    ],
  });
  const onlyUser = ["login.username"];

  it("ist beim Code per E-Mail „Erneut abrufen“ ohne Passwort, der Benutzer reicht", () => {
    const a = account({ loginMethod: "email-code", secretNames: onlyUser });
    expect(nextStep(a, several)).toBe("retry");
    expect(signInBy(a, several)).toBe("auto");
    const none = account({ loginMethod: "email-code", secretNames: [] });
    expect(nextStep(none, several)).toBe("login");
  });

  it("nimmt ohne Wahl den Standardweg des Rezepts", () => {
    const a = account({ secretNames: onlyUser });
    expect(nextStep(a, several)).toBe("login");
    expect(nextStep(a, { ...several, defaultLoginMethod: "email-code" })).toBe("retry");
  });

  it("bleibt bei Google „Anmelden“, auch mit gespeichertem Passwort oder Quelle", () => {
    for (const credentialMode of ["stored", "source"] as const) {
      const a = account({ loginMethod: "google", credentialMode });
      expect(nextStep(a, several)).toBe("login");
      expect(secondStep(a, several)).toBeNull();
    }
  });

  it("bleibt „Anmelden“, wenn das Rezept den gewählten Weg nicht mehr anbietet", () => {
    expect(nextStep(account({ loginMethod: "sms-code" }), several)).toBe("login");
  });
});

describe("nextStep vor dem ersten Abruf", () => {
  const fresh = (over: Parameters<typeof account>[0] = {}) =>
    ({ ...account(over), lastRun: null }) as Account;

  it("ist „Abrufen“, wenn sich der Abruf mit Zugangsdaten selbst anmeldet, mit „Neu anmelden“ im Menü", () => {
    expect(nextStep(fresh(), recipe())).toBe("fetch");
    expect(secondStep(fresh(), recipe())).toBe("login");
    expect(nextStep(fresh({ secretNames: [], credentialMode: "source" }), recipe())).toBe("fetch");
  });

  it("bleibt „Anmelden“ ohne Zugangsdaten oder ohne automatischen Login", () => {
    expect(nextStep(fresh({ secretNames: [] }), recipe())).toBe("login");
    expect(nextStep(fresh(), windowOnly())).toBe("login");
  });
});

describe("nextStep mit Quelle oder Unlesbarem", () => {
  it("bietet „Erneut abrufen“ an, wenn die Zugangsdaten aus einer Quelle kommen (#65)", () => {
    const a = account({ secretNames: [], credentialMode: "source" });
    expect(nextStep(a, recipe())).toBe("retry");
    expect(signInBy(a, recipe())).toBe("auto");
  });

  it("lässt unlesbare Geheimnisse vorgehen, der Hinweis verspricht dann keinen Login", () => {
    const a = account({ secretNames: [], credentialMode: "source", secretsUnreadable: true });
    expect(nextStep(a, recipe())).toBe("secrets");
    expect(signInBy(a, recipe())).toBeNull();
  });

  it("bleibt bei „Anmelden“, wenn die Sitzung nicht lesbar ist, der Hinweis ebenso", () => {
    const a = account({ sessionUnreadable: true });
    expect(nextStep(a, recipe())).toBe("login");
    expect(signInBy(a, recipe())).toBeNull();
  });
});

describe("nextStep ohne Sitzung nach einem früheren Abruf (etwa nach „Sitzung vergessen“, #246)", () => {
  it("ist „Anmelden“ ohne automatischen Login, sonst führt der Knopf in einen Abruf, der nur scheitern kann", () => {
    for (const status of ["ok", "failed"]) {
      expect(nextStep(account({ status, secretNames: [] }), recipe())).toBe("login");
      expect(nextStep(account({ status, secretNames: ["login.username"] }), recipe())).toBe(
        "login",
      );
      expect(nextStep(account({ status }), windowOnly())).toBe("login");
    }
  });

  it("bleibt beim Abruf, wenn er sich selbst anmeldet", () => {
    expect(nextStep(account({ status: "ok" }), recipe())).toBe("fetch");
    expect(nextStep(account({ status: "failed" }), recipe())).toBe("retry");
  });

  it("richtet sich nach dem Anmeldeweg des Kontos (#144): mit Code reicht der Benutzer, bei Google hilft kein Passwort", () => {
    const several = recipe({
      loginMethods: [
        { method: "password", mode: "auto" },
        { method: "email-code", mode: "auto" },
        { method: "google", mode: "window" },
      ],
    });
    const code = account({
      status: "ok",
      loginMethod: "email-code",
      secretNames: ["login.username"],
    });
    expect(nextStep(code, several)).toBe("fetch");
    expect(nextStep(account({ status: "ok", loginMethod: "google" }), several)).toBe("login");
  });

  it("gilt auch vor dem ersten Abruf: Meldet er sich selbst an, ist er der Schritt", () => {
    const fresh = (over: Parameters<typeof account>[0] = {}) =>
      ({ ...account(over), lastRun: null }) as Account;
    expect(nextStep(fresh(), recipe())).toBe("fetch");
    expect(nextStep(fresh({ secretNames: [] }), recipe())).toBe("login");
    expect(nextStep(fresh(), windowOnly())).toBe("login");
  });

  it("wechselt nicht, solange ein Abruf läuft", () => {
    for (const status of ["running", "waiting"])
      expect(nextStep(account({ status, secretNames: [] }), recipe())).toBe("fetch");
  });

  it("gilt nicht für API-Rezepte, sie haben keine Sitzung", () => {
    const api = recipe({ kind: "api", loginMethods: [], defaultLoginMethod: null });
    expect(nextStep(account({ status: "ok", secretNames: [] }), api)).toBe("fetch");
  });
});

describe("zweiter Weg im Menü neben dem nächsten Schritt", () => {
  it("ist „Anmelden“, wenn „Erneut abrufen“ den automatischen Login auslöst", () => {
    expect(secondStep(account({}), recipe())).toBe("login");
  });

  it("ist „Erneut abrufen“, wenn der Login mit Zugangsdaten gescheitert ist (etwa nach neuem Passwort)", () => {
    const errors = [{ step: "Anmelden", message: "Nach dem Login nicht angemeldet" }];
    expect(nextStep(account({ errors }), recipe())).toBe("login");
    expect(secondStep(account({ errors }), recipe())).toBe("retry");
  });

  it("bleibt leer bei „Anmelden“ ohne Zugangsdaten oder ohne automatischen Login", () => {
    expect(secondStep(account({ secretNames: [] }), recipe())).toBeNull();
    expect(secondStep(account({}), windowOnly())).toBeNull();
  });

  it("gibt es bei API-Rezepten nicht", () => {
    expect(
      secondStep(account({}), recipe({ kind: "api", loginMethods: [], defaultLoginMethod: null })),
    ).toBeNull();
  });
});

describe("Schlüssel der Zugangsdaten", () => {
  it("passen zu denen des Servers", () => {
    expect(LOGIN_SECRETS).toEqual([LOGIN_KEYS.username, LOGIN_KEYS.password]);
  });
});

describe("Hinweis unter „Anmeldung nötig“", () => {
  it("kündigt den automatischen Login nur an, wenn er möglich ist", () => {
    expect(signInBy(account({}), recipe())).toBe("auto");
    expect(signInBy(account({ secretNames: [] }), recipe())).toBeNull();
  });

  it("verweist nach einer neueren Sitzung auf die Sitzung, nicht auf den automatischen Login", () => {
    const later = "2026-12-10T10:05:00.000Z";
    expect(signInBy(account({ sessionSavedAt: later }), windowOnly())).toBe("session");
  });
});
