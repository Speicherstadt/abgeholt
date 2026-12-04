/** Einzahl und Mehrzahl in den Texten der Rückfrage vor „Vorhandene senden“ an ein E-Mail-Ziel (Paraglide, Intl.PluralRules). */
import { expect, it } from "vitest";
import { existing_email_confirm, existing_email_question } from "../src/ui/paraglide/messages.js";

it("eine Rechnung heißt eine Mail, nicht „1 Mails“", () => {
  for (const locale of ["de", "en"] as const) {
    expect(existing_email_question({ count: 1, target: "K" }, { locale })).not.toMatch(
      /1 (Mails|e-mails)/,
    );
    expect(existing_email_confirm({ count: 1 }, { locale })).not.toMatch(/1 (Mails|e-mails)/);
  }
  expect(existing_email_question({ count: 1, target: "K" }, { locale: "de" })).toBe(
    "An „K“ geht dann eine Mail. Senden?",
  );
  expect(existing_email_confirm({ count: 3 }, { locale: "de" })).toBe("3 Mails senden");
  expect(existing_email_confirm({ count: 1 }, { locale: "en" })).toBe("Send e-mail");
  expect(existing_email_confirm({ count: 3 }, { locale: "en" })).toBe("Send 3 e-mails");
});
