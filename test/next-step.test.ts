/**
 * Nächster Schritt in der Kontenliste nach „Anmeldung nötig“: Kann sich das Rezept mit hinterlegten Zugangsdaten
 * selbst anmelden, löst „Erneut abrufen“ den Login aus. Das Login-Fenster bleibt der Schritt, wenn Zugangsdaten
 * oder autoLogin fehlen oder der Login mit Zugangsdaten schon gescheitert ist.
 */
import { describe, expect, it } from "vitest";
import { LOGIN_KEYS } from "../src/server/service/context.ts";
import type { Account, Recipe } from "../src/ui/api.ts";
import { canRetryInMenu, LOGIN_SECRETS, nextStep, signInBy } from "../src/ui/pages/next-step.ts";

const STARTED = "2026-12-10T10:00:00.000Z";

const recipe = (over: Partial<Recipe> = {}) =>
  ({ id: "o2-de", kind: "browser", autoLogin: true, ...over }) as Recipe;

const account = (over: {
  secretNames?: string[];
  errors?: { step: string; message: string }[];
  sessionSavedAt?: string | null;
  credentialMode?: "stored" | "source";
  secretsUnreadable?: boolean;
}) =>
  ({
    id: "a1",
    recipeId: "o2-de",
    secretNames: over.secretNames ?? ["login.username", "login.password"],
    sessionSavedAt: over.sessionSavedAt ?? null,
    credentialMode: over.credentialMode ?? "stored",
    secretsUnreadable: over.secretsUnreadable ?? false,
    sessionUnreadable: false,
    lastRun: {
      status: "login_required",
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
    expect(nextStep(account({}), recipe({ autoLogin: false }))).toBe("login");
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

describe("Zugangsdaten aus einer Quelle", () => {
  const source = { credentialMode: "source" as const, secretNames: [] };

  it("zählen wie hinterlegte: „Erneut abrufen“ holt sie und meldet sich an", () => {
    expect(nextStep(account(source), recipe())).toBe("retry");
    expect(nextStep(account(source), recipe({ autoLogin: false }))).toBe("login");
  });
});

describe("„Erneut abrufen“ im Menü", () => {
  const errors = [{ step: "Anmelden", message: "Nach dem Login nicht angemeldet" }];

  it("steht dort, wenn der automatische Login gescheitert ist (etwa nach korrigiertem Passwort)", () => {
    expect(canRetryInMenu(account({ errors }), recipe())).toBe(true);
  });

  it("fehlt, wenn es schon der nächste Schritt ist", () => {
    expect(canRetryInMenu(account({}), recipe())).toBe(false);
  });

  it("fehlt ohne Zugangsdaten, ohne automatischen Login und bei unlesbaren Geheimnissen", () => {
    expect(canRetryInMenu(account({ errors, secretNames: [] }), recipe())).toBe(false);
    expect(canRetryInMenu(account({ errors }), recipe({ autoLogin: false }))).toBe(false);
    expect(canRetryInMenu(account({ errors, secretsUnreadable: true }), recipe())).toBe(false);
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
    expect(signInBy(account({ sessionSavedAt: later }), recipe({ autoLogin: false }))).toBe(
      "session",
    );
  });
});
