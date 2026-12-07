/**
 * Verbindungsoptionen und Sicherheit für IMAP (`src/server/mail.ts`) und SMTP (`src/server/smtp.ts`):
 * TLS/STARTTLS je Port, Timeouts, gekürzte Fehlertexte ohne Absturz bei Nicht-Error-Werten und Schutz
 * vor STARTTLS-Downgrade.
 */
import { createServer } from "node:net";
import { ImapFlow } from "imapflow";
import { afterEach, describe, expect, it, vi } from "vitest";
import { imapClientOptions, isMailboxAuthRefused, testMailbox } from "../src/server/mail.ts";
import { smtpTransportOptions } from "../src/server/smtp.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

const mailBase = {
  host: "imap.example.org",
  user: "kunde@example.org",
  password: "geheim-test-passwort",
  folder: "INBOX",
};

describe("IMAP-Optionen und Fehlerbehandlung", () => {
  it("setzt TLS auf Port 993 und verbindliches STARTTLS auf anderen Ports", () => {
    expect(imapClientOptions({ ...mailBase, port: 993 })).toMatchObject({
      host: "imap.example.org",
      port: 993,
      secure: true,
      auth: { user: mailBase.user, pass: mailBase.password },
      logger: false,
      emitLogs: false,
      connectionTimeout: 20_000,
      greetingTimeout: 20_000,
      socketTimeout: 60_000,
    });
    expect(imapClientOptions({ ...mailBase, port: 993 }).doSTARTTLS).toBeUndefined();

    expect(imapClientOptions({ ...mailBase, port: 143 })).toMatchObject({
      host: "imap.example.org",
      port: 143,
      secure: false,
      doSTARTTLS: true,
      logger: false,
      emitLogs: false,
    });
  });

  it("Angriff: IMAP ohne STARTTLS bricht ab, bevor Zugangsdaten gesendet werden", async () => {
    const received: string[] = [];
    const server = createServer((socket) => {
      socket.write("* OK [CAPABILITY IMAP4rev1 AUTH=PLAIN] Fake IMAP ready\r\n");
      socket.on("data", (chunk) => {
        const text = chunk.toString("utf8");
        received.push(text);
        const tag = text.split(" ")[0] ?? "A1";
        socket.write(`${tag} NO STARTTLS not supported\r\n`);
      });
      socket.on("error", () => {});
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;

    try {
      await expect(testMailbox({ ...mailBase, host: "127.0.0.1", port })).rejects.toThrow();
    } finally {
      server.close();
    }

    const transcript = received.join("");
    expect(transcript).not.toContain(mailBase.password);
    expect(transcript).not.toMatch(/\b(LOGIN|AUTHENTICATE)\b/i);
  });

  it("kürzt Fehlertexte auf die erste Zeile (max. 300 Zeichen) und stürzt bei null/undefined nicht ab", async () => {
    vi.spyOn(ImapFlow.prototype, "connect").mockRejectedValueOnce(
      new Error(`${"x".repeat(350)}\nzweite Zeile mit Detail`),
    );
    await expect(testMailbox({ ...mailBase, port: 993 })).rejects.toThrow(
      new RegExp(`^${"x".repeat(300)}$`),
    );

    vi.spyOn(ImapFlow.prototype, "connect").mockRejectedValueOnce("Nur Text\nzweite Zeile");
    await expect(testMailbox({ ...mailBase, port: 993 })).rejects.toThrow(/^Nur Text$/);

    vi.spyOn(ImapFlow.prototype, "connect").mockRejectedValueOnce(null);
    await expect(testMailbox({ ...mailBase, port: 993 })).rejects.toThrow(/^null$/);

    vi.spyOn(ImapFlow.prototype, "connect").mockRejectedValueOnce(undefined);
    await expect(testMailbox({ ...mailBase, port: 993 })).rejects.toThrow(/^undefined$/);

    vi.spyOn(ImapFlow.prototype, "connect").mockRejectedValueOnce(
      Object.assign(new Error("Invalid credentials"), { authenticationFailed: true }),
    );
    const authError = await testMailbox({ ...mailBase, port: 993 }).catch((e: unknown) => e);
    expect(isMailboxAuthRefused(authError)).toBe(true);
  });
});

describe("SMTP-Transportoptionen", () => {
  const smtpBase = {
    host: "smtp.example.org",
    user: "kunde@example.org",
    password: "geheim-test-passwort",
  };

  it("setzt TLS auf Port 465, STARTTLS sonst, plain nur für Tests und die festen Timeouts", () => {
    expect(smtpTransportOptions({ ...smtpBase, port: 465 })).toMatchObject({
      host: "smtp.example.org",
      port: 465,
      secure: true,
      requireTLS: false,
      ignoreTLS: false,
      auth: { user: smtpBase.user, pass: smtpBase.password },
      connectionTimeout: 30_000,
      greetingTimeout: 30_000,
      socketTimeout: 60_000,
      name: "[127.0.0.1]",
      logger: false,
      debug: false,
      transactionLog: false,
      disableFileAccess: true,
      disableUrlAccess: true,
    });

    expect(smtpTransportOptions({ ...smtpBase, port: 587 })).toMatchObject({
      port: 587,
      secure: false,
      requireTLS: true,
      ignoreTLS: false,
    });

    expect(smtpTransportOptions({ ...smtpBase, port: 2525 }, { plain: true })).toMatchObject({
      port: 2525,
      secure: false,
      requireTLS: false,
      ignoreTLS: true,
    });
  });
});
