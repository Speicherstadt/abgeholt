/**
 * Nachprüfung 3 zu #64 (TDD, Gegenprobe): Beim Löschen eines Kontos verwirft die Demo dessen offene Zustellungen an
 * Ziele ohne „alle Konten“ (src/ui/demo/target-accounts.ts, discardForDeletedAccount), wie der Server. Der vorhandene
 * Demo-Test prüft nur, dass sie wegfallen; ohne die Schonung von Zugestelltem, von Zielen mit „alle Konten“ und von
 * anderen Konten blieb er grün. Absicherung: auf dem geprüften Stand grün.
 */
import { describe, expect, it } from "vitest";
import type { DemoState } from "../src/ui/demo/data.ts";
import { discardForDeletedAccount } from "../src/ui/demo/target-accounts.ts";

describe("Nachprüfung 3 #64: Demo, Konto löschen", () => {
  it("Absicherung: die Demo verwirft beim Löschen nur offene Zustellungen dieses Kontos an Ziele ohne „alle Konten“, sonst verschwinden dort Zugestelltes, Zustellungen anderer Konten und die an Ziele mit „alle Konten“", () => {
    const state = {
      accounts: [{ id: "a" }, { id: "b" }],
      webhooks: [
        { id: "auswahl", accounts: ["a", "b"] },
        { id: "alle", accounts: "all" },
      ],
      invoices: [
        { id: "ia1", accountId: "a" },
        { id: "ia2", accountId: "a" },
        { id: "ib1", accountId: "b" },
      ],
      deliveries: [
        { id: "weg", webhookId: "auswahl", invoiceId: "ia1", status: "pending" },
        { id: "weg-gescheitert", webhookId: "auswahl", invoiceId: "ia1", status: "failed" },
        { id: "zugestellt", webhookId: "auswahl", invoiceId: "ia2", status: "sent" },
        { id: "anderes-konto", webhookId: "auswahl", invoiceId: "ib1", status: "pending" },
        { id: "alle-konten", webhookId: "alle", invoiceId: "ia1", status: "pending" },
      ],
    } as unknown as DemoState;
    discardForDeletedAccount(state, "a");
    expect(state.deliveries.map((d) => d.id).sort()).toEqual(
      ["alle-konten", "anderes-konto", "zugestellt"].sort(),
    );
  });
});
