/** Reihenfolge der Kontenliste (src/ui/account-order.ts): was auf dich wartet zuerst, danach springt nichts mehr */
import { describe, expect, it } from "vitest";
import { accountOrder } from "../src/ui/account-order.ts";
import type { Recipe } from "../src/ui/api.ts";

type Row = Parameters<typeof accountOrder>[0][number];
const row = (id: string, status: NonNullable<Row["lastRun"]>["status"] | null): Row => ({
  id,
  recipeId: "schnittstelle",
  sessionSavedAt: null,
  loginMethod: null,
  credentialMode: "stored",
  secretNames: [],
  secretsUnreadable: false,
  sessionUnreadable: false,
  heldInvoices: null,
  lastRun: status ? { status } : null,
});

const recipes = [
  { id: "schnittstelle", kind: "api", loginMethods: [], defaultLoginMethod: null },
  {
    id: "portal",
    kind: "browser",
    loginMethods: [{ method: "password", mode: "auto" }],
    defaultLoginMethod: "password",
  },
] as unknown as Recipe[];

describe("Reihenfolge der Konten", () => {
  it("stellt beim Öffnen gescheiterte, wartende und abgemeldete Konten nach oben und lässt sonst die Reihenfolge, damit man nicht suchen muss", () => {
    const list = [
      row("ok", "ok"),
      row("neu", null),
      row("abgemeldet", "login_required"),
      row("läuft", "running"),
      row("gescheitert", "failed"),
      row("code", "waiting"),
    ];
    expect(accountOrder(list, undefined, recipes)).toEqual([
      "abgemeldet",
      "gescheitert",
      "code",
      "ok",
      "neu",
      "läuft",
    ]);
  });

  it("stellt ein Konto mit offener Frage nach dem ersten Abruf nach oben, wie der Punkt in der Navigation", () => {
    const question = { ...row("frage", "ok"), heldInvoices: { count: 1, targets: [] } } as Row;
    expect(accountOrder([row("ok", "ok"), question], undefined, recipes)).toEqual(["frage", "ok"]);
  });

  it("lässt jede Zeile an ihrem Platz, wenn sich der Stand ändert; gelöschte fallen weg, neue kommen ans Ende", () => {
    const list = [row("a", "ok"), row("neu", "failed"), row("c", "failed")];
    expect(accountOrder(list, ["c", "b", "a"], recipes)).toEqual(["c", "a", "neu"]);
  });

  it("stellt ein Konto nach oben, das nur wegen der fehlenden Sitzung „Anmelden“ zeigt, sonst sucht man es nach „Sitzung vergessen“ (#246)", () => {
    const portal = (id: string, over: Partial<Row> = {}) => ({
      ...row(id, "ok"),
      recipeId: "portal",
      ...over,
    });
    const list = [
      portal("angemeldet", { sessionSavedAt: "2027-01-01T10:00:00.000Z" }),
      portal("selbst", { secretNames: ["login.username", "login.password"] }),
      portal("läuft", { lastRun: { status: "running" } }),
      portal("vergessen"),
      portal("neu", { lastRun: null }),
    ];
    expect(accountOrder(list, undefined, recipes)).toEqual([
      "vergessen",
      "neu",
      "angemeldet",
      "selbst",
      "läuft",
    ]);
  });

  it("stellt ein Konto mit nicht lesbarer Sitzung oder nicht lesbaren Zugangsdaten nach oben, sein Knopf heißt nicht „Abrufen“", () => {
    const list = [
      row("ok", "ok"),
      { ...row("zugangsdaten", "ok"), secretsUnreadable: true },
      {
        ...row("sitzung", "ok"),
        recipeId: "portal",
        secretNames: ["login.username", "login.password"],
        sessionUnreadable: true,
      },
    ];
    expect(accountOrder(list, undefined, recipes)).toEqual(["zugangsdaten", "sitzung", "ok"]);
  });
});
