/** Demo: Benutzername gespeicherter Zugangsdaten wie beim Server, bei einer Quelle keiner. Alle Werte erfunden. */
import { describe, expect, it } from "vitest";
import { demoResponse, resetDemo } from "../src/ui/demo/api.ts";

type DemoAccount = { id: string; loginUsername: string | null; secretNames: string[] };

describe("Demo: Benutzername wie beim Server", () => {
  it("Anlegen gespeichert mit Benutzernamen, mit Quelle ohne; „-“ löscht ihn", async () => {
    resetDemo();
    const stored = await demoResponse<DemoAccount>("POST", "/accounts", {
      recipeId: "github",
      name: "Gespeichert",
      credentialMode: "stored",
      secrets: { "login.username": "ich@beispiel.test", "login.password": "pw" },
    });
    expect(stored.loginUsername).toBe("ich@beispiel.test");
    const source = await demoResponse<DemoAccount>("POST", "/accounts", {
      recipeId: "github",
      name: "Quelle",
      credentialMode: "source",
      credentialTemplate: "bw",
      credentialRef: "example.com",
      secrets: { "login.username": "ich@beispiel.test", "login.password": "pw" },
    });
    expect(source.loginUsername).toBeNull();
    const cleared = await demoResponse<DemoAccount>("PATCH", `/accounts/${stored.id}`, {
      secrets: { "login.username": "-", "login.password": "" },
    });
    expect(cleared.loginUsername).toBeNull();
    const list = await demoResponse<{ data: DemoAccount[] }>("GET", "/accounts");
    expect(list.data.find((a) => a.id === stored.id)?.loginUsername).toBeNull();
  });
});
