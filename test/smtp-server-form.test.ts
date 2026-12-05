/** Startwerte „Server zum Senden“ in den Einstellungen (src/ui/smtp-server.ts) */
import { describe, expect, it } from "vitest";
import type { MailPreset, SmtpSettings } from "../src/ui/api.ts";
import { presetOf, serverStart } from "../src/ui/smtp-server.ts";

const presets: Record<string, MailPreset> = {
  gmail: { host: "imap.gmail.com", port: 993, smtp: { host: "smtp.gmail.com", port: 465 } },
};
const saved = (s: Partial<SmtpSettings> & { source: SmtpSettings["source"] }) =>
  ({
    host: "",
    port: 0,
    user: "",
    hasPassword: true,
    serverFromMailbox: false,
    ...s,
  }) as SmtpSettings;

describe("Server zum Senden", () => {
  it("Postfach auf eigenem Server: keine Vorlage, Felder leer, nichts vorbelegt", () => {
    expect(presetOf(presets, "mail.eigener-server.example")).toBeUndefined();
    // So stand es in der Testinstanz: „wie das Postfach“ ohne Server gespeichert
    expect(serverStart("mailbox", saved({ source: "mailbox" }))).toEqual({ host: "", port: "" });
    expect(serverStart("mailbox", null)).toEqual({ host: "", port: "" });
    // Der Server des eigenen Zugangs wird beim Umschalten nicht übernommen
    expect(
      serverStart("mailbox", saved({ source: "own", host: "smtp.gmail.com", port: 465 })),
    ).toEqual({ host: "", port: "" });
  });

  it("Postfach auf eigenem Server mit gespeichertem Server: der steht darin", () => {
    expect(
      serverStart(
        "mailbox",
        saved({ source: "mailbox", host: "smtp.eigener-server.example", port: 587 }),
      ),
    ).toEqual({ host: "smtp.eigener-server.example", port: "587" });
  });

  it("Postfach mit Vorlage: Server aus der Vorlage; Startwerte der Felder nicht davon gefüllt", () => {
    expect(presetOf(presets, " IMAP.gmail.com ")).toEqual({
      key: "gmail",
      host: "smtp.gmail.com",
      port: 465,
    });
    expect(
      serverStart(
        "mailbox",
        saved({ source: "mailbox", host: "smtp.gmail.com", port: 465, serverFromMailbox: true }),
      ),
    ).toEqual({ host: "", port: "" });
  });

  it("eigener Zugang: gespeicherter eigener Server, sonst Port 465", () => {
    expect(serverStart("own", saved({ source: "own", host: "smtp.x.example", port: 587 }))).toEqual(
      {
        host: "smtp.x.example",
        port: "587",
      },
    );
    expect(serverStart("own", null)).toEqual({ host: "", port: "465" });
  });
});
