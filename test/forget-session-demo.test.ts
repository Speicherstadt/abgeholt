/** „Sitzung vergessen“ (#246) in der Demo: dieselben Folgen und Ablehnungen wie beim Server. */
import { beforeEach, describe, expect, it } from "vitest";
import type { Account } from "../src/ui/api.ts";
import { demoResponse, resetDemo } from "../src/ui/demo/api.ts";
import { until } from "./helpers.ts";

const accounts = async () => (await demoResponse<{ data: Account[] }>("GET", "/accounts")).data;
const byName = async (name: string) => (await accounts()).find((a) => a.name === name)!;
const forget = (a: Account) => demoResponse<Account>("DELETE", `/accounts/${a.id}/session`);

describe("Sitzung vergessen in der Demo", () => {
  beforeEach(resetDemo);

  /** Ruft das Konto ab und wartet, bis der Abruf nicht mehr läuft */
  const fetched = async (name: string) => {
    await demoResponse("POST", `/accounts/${(await byName(name)).id}/runs`);
    return until(
      () => byName(name),
      (a) => a.lastRun?.status !== "running",
    );
  };

  it("GitHub fragt ohne Sitzung nicht nach einem Code, sonst meldet die Demo Erfolg, obwohl niemand angemeldet ist", async () => {
    await forget(await byName("GitHub"));
    expect((await fetched("GitHub")).lastRun?.status).toBe("login_required");
  });

  it("mit nachträglich hinterlegten Zugangsdaten meldet sich der nächste Abruf selbst an, wie es die Rückfrage ankündigt", async () => {
    const github = await byName("GitHub");
    await demoResponse("PATCH", `/accounts/${github.id}`, {
      credentialMode: "stored",
      secrets: { "login.username": "beispiel", "login.password": "beispiel", "login.totp": "" },
    });
    await forget(github);
    const after = await fetched("GitHub");
    expect(after.secretNames).toEqual(["login.username", "login.password"]);
    // Angemeldet, GitHub fragt nur noch nach dem Code
    expect(after.lastRun?.status).toBe("waiting");
    expect(after.sessionSavedAt).not.toBeNull();
  });

  it("mit dem Benutzernamen allein meldet sich der Abruf nicht an, sonst klappt in der Demo, was beim Server scheitert", async () => {
    const github = await byName("GitHub");
    await demoResponse("PATCH", `/accounts/${github.id}`, {
      credentialMode: "stored",
      secrets: { "login.username": "beispiel", "login.password": "", "login.totp": "" },
    });
    await forget(github);
    expect((await fetched("GitHub")).lastRun?.status).toBe("login_required");
  });

  it("danach ist das Konto nicht angemeldet, und der nächste Abruf verlangt ohne Zugangsdaten eine Anmeldung, wie es die Rückfrage ankündigt", async () => {
    const before = await byName("eBay");
    expect(before.sessionSavedAt).not.toBeNull();
    expect(await forget(before)).toEqual({ ...before, sessionSavedAt: null });

    expect((await fetched("eBay")).lastRun?.status).toBe("login_required");
  });

  it("danach zählt das Konto für den Punkt in der Navigation, wie beim Server", async () => {
    const waiting = async () =>
      (await demoResponse<{ accountsNeedingAttention: number }>("GET", "/overview"))
        .accountsNeedingAttention;
    const before = await waiting();
    await forget(await byName("eBay"));
    expect(await waiting()).toBe(before + 1);
  });

  it("lehnt während eines Abrufs und bei offenem Login-Fenster ab, sonst zeigt die Demo etwas, das der Server nicht tut", async () => {
    const ebay = await byName("eBay");
    await demoResponse("POST", `/accounts/${ebay.id}/runs`);
    await expect(forget(ebay)).rejects.toThrow(/Abruf/);
    const amazon = await byName("Amazon privat");
    await demoResponse("POST", `/accounts/${amazon.id}/login`);
    await expect(forget(amazon)).rejects.toThrow(/Login-Fenster/);
  });

  it("lehnt auch ab, während der Abruf auf einen Code wartet, sonst vergisst die Demo mitten im Abruf", async () => {
    const github = await fetched("GitHub");
    expect(github.lastRun?.status).toBe("waiting");
    await expect(forget(github)).rejects.toThrow(/Abruf/);
    expect((await byName("GitHub")).sessionSavedAt).toBe(github.sessionSavedAt);
  });

  it("die abgelaufene Sitzung des Handyvertrags verlangt eine Anmeldung, sonst zeigt die Demo den Fall nicht mehr", async () => {
    expect((await fetched("Handyvertrag")).lastRun?.status).toBe("login_required");
  });
});

describe("Zugangsdaten in der Demo nach dem Bearbeiten", () => {
  beforeEach(resetDemo);

  const patch = (a: Account, body: unknown) =>
    demoResponse<Account>("PATCH", `/accounts/${a.id}`, body);
  const secrets = { "login.username": "beispiel", "login.password": "beispiel" };

  it("„-“ löscht ein Geheimnis, sonst meldet sich die Demo mit einem gelöschten Passwort an", async () => {
    const github = await byName("GitHub");
    await patch(github, { credentialMode: "stored", secrets });
    const removed = { "login.username": "", "login.password": "-" };
    const after = await patch(github, { credentialMode: "stored", secrets: removed });
    expect(after.secretNames).toEqual(["login.username"]);
  });

  it("der Wechsel zu einer Quelle entfernt die Zugangsdaten am Konto, sonst stehen sie nach dem Zurückwechseln noch da", async () => {
    const github = await byName("GitHub");
    await patch(github, { credentialMode: "stored", secrets });
    await patch(github, {
      credentialMode: "source",
      credentialTemplate: "beispiel",
      credentialRef: "github.com",
      secrets: {},
    });
    const back = await patch(github, { credentialMode: "stored", secrets: {} });
    expect(back.secretNames).toEqual([]);
  });
});
