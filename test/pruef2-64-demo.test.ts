/**
 * Nachprüfung #64: Die Demo (src/ui/demo/) soll sich verhalten wie der Server. Nach der Prüfung zählt der Server beim
 * Ändern der Auswahl nur, was genau diese Änderung wegnimmt (service/target-accounts.ts, openRemoved), und verwirft
 * beim Löschen eines Kontos dessen offene Zustellungen an Ziele ohne „alle Konten“. Die Demo rechnet noch nach der
 * alten Regel.
 */
import { describe, expect, it } from "vitest";
import { demoResponse, resetDemo } from "../src/ui/demo/api.ts";
import type { DemoState } from "../src/ui/demo/data.ts";
import { discardOutside, toggledSelection } from "../src/ui/demo/target-accounts.ts";

/** Konten A–D, ein Ziel nur für B und eine wartende Zustellung einer Rechnung ohne Konto (ihr Konto wurde gelöscht) */
function state() {
  return {
    accounts: ["a", "b", "c", "d"].map((id) => ({ id })),
    webhooks: [{ id: "w", accounts: ["b"] }],
    invoices: [{ id: "i1", accountId: null }],
    deliveries: [{ id: "z1", webhookId: "w", invoiceId: "i1", status: "pending" }],
  } as unknown as DemoState;
}

describe("Nachprüfung #64: Demo wie Server", () => {
  it("ohne die Regel des Servers fragt die Demo beim Anhaken eines Kontos, ob offene Zustellungen verworfen werden", () => {
    const s = state();
    const next = toggledSelection(s, ["b"], { accountId: "c", selected: true });
    expect(next).toEqual(["b", "c"]);
    expect(() => discardOutside(s, "w", next, false)).not.toThrow();
    expect(s.deliveries).toHaveLength(1);
  });

  it("ohne die Regel des Servers fragt die Demo beim Abwählen eines Kontos ohne eigene offene Zustellungen nach Verwerfen", () => {
    const s = state();
    s.webhooks[0] = { ...s.webhooks[0], accounts: ["b", "c"] } as DemoState["webhooks"][number];
    const next = toggledSelection(s, ["b", "c"], { accountId: "c", selected: false });
    expect(next).toEqual(["b"]);
    expect(() => discardOutside(s, "w", next, false)).not.toThrow();
  });

  it("ohne die Regel des Servers gehen in der Demo wartende Rechnungen eines gelöschten Kontos noch an ein Ziel ohne „alle Konten“", async () => {
    resetDemo();
    const { data: accounts } = await demoResponse<{ data: { id: string }[] }>("GET", "/accounts");
    const accountId = accounts[0]?.id ?? "";
    const hook = await demoResponse<{ id: string }>("POST", "/webhooks", {
      name: "NurEins",
      url: "https://nur-eins.example/upload",
      fileField: "file",
      accounts: [accountId],
    });
    await demoResponse("POST", `/webhooks/${hook.id}/send-existing`);
    await demoResponse("DELETE", `/accounts/${accountId}`);
    const { data } = await demoResponse<{ data: { webhookId: string; status: string }[] }>(
      "GET",
      "/deliveries",
    );
    expect(data.filter((d) => d.webhookId === hook.id && d.status !== "sent")).toEqual([]);
  });
});
