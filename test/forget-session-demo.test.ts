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

  it("danach ist das Konto nicht angemeldet, und der nächste Abruf verlangt ohne Zugangsdaten eine Anmeldung, wie es die Rückfrage ankündigt", async () => {
    const before = await byName("eBay");
    expect(before.sessionSavedAt).not.toBeNull();
    expect(await forget(before)).toEqual({ ...before, sessionSavedAt: null });

    await demoResponse("POST", `/accounts/${before.id}/runs`);
    const after = await until(
      () => byName("eBay"),
      (a) => a.lastRun?.status !== "running",
    );
    expect(after.lastRun?.status).toBe("login_required");
  });

  it("lehnt während eines Abrufs und bei offenem Login-Fenster ab, sonst zeigt die Demo etwas, das der Server nicht tut", async () => {
    const ebay = await byName("eBay");
    await demoResponse("POST", `/accounts/${ebay.id}/runs`);
    await expect(forget(ebay)).rejects.toThrow(/Abruf/);
    const amazon = await byName("Amazon privat");
    await demoResponse("POST", `/accounts/${amazon.id}/login`);
    await expect(forget(amazon)).rejects.toThrow(/Login-Fenster/);
  });
});
