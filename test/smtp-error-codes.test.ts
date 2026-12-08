/**
 * Versand per SMTP mit Code (Issue #80, Schritt b): 534, 535 und fehlendes STARTTLS bekommen eigene Codes, andere
 * Ablehnungen und Netzfehler einen allgemeinen; die rohe Antwort des Servers steht dahinter, der deutsche Satz bleibt.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDb } from "../src/server/db/index.ts";
import { loadCipher } from "../src/server/secrets.ts";
import { createService } from "../src/server/service.ts";
import { sendMail } from "../src/server/smtp.ts";
import { testDir } from "./helpers.ts";
import { type SmtpTestServer, startSmtpServer } from "./smtp-server.ts";

const PASSWORD = "Pw-smtp-7c2q";
const USER = "abgeholt-test@example.invalid";

const send = (port: number) =>
  sendMail(
    { host: "127.0.0.1", port, user: USER, password: PASSWORD },
    { from: USER, to: "a@b.example", subject: "x", text: "y" },
    { plain: true },
  );

describe("Versand: Code und rohe Antwort des Servers", () => {
  let server: SmtpTestServer;
  beforeEach(async () => {
    server = await startSmtpServer();
  });
  afterEach(async () => {
    await server.close();
  });

  it("535: Anmeldung abgelehnt, die Antwort roh dahinter, der deutsche Satz wie bisher", async () => {
    server.replies.auth = "535 Incorrect authentication data";
    expect(await send(server.port)).toEqual({
      ok: false,
      code: 535,
      error:
        "Benutzername oder Passwort wurden abgelehnt. Prüf den Zugang in den Einstellungen (SMTP 535 Incorrect authentication data)",
      messageCode: "smtp_auth_refused",
      detail: "535 Incorrect authentication data",
    });
  });

  it("534 5.7.9: App-Passwort nötig", async () => {
    server.replies.auth = "534 5.7.9 Application-specific password required";
    expect(await send(server.port)).toMatchObject({
      ok: false,
      code: 534,
      messageCode: "smtp_app_password_required",
      detail: "534 5.7.9 Application-specific password required",
    });
  });

  it("STARTTLS fehlt: eigener Code, die Antwort des Servers roh dahinter", async () => {
    // Der Testserver kündigt kein STARTTLS an; außer an Port 465 verlangt der Versand STARTTLS
    const result = await sendMail(
      { host: "127.0.0.1", port: server.port, user: USER, password: PASSWORD },
      { from: USER, to: "a@b.example", subject: "x", text: "y" },
    );
    expect(result).toMatchObject({
      ok: false,
      code: 502,
      messageCode: "smtp_starttls_missing",
      detail: "502 5.5.2 Command not recognized",
    });
    expect(result.ok ? "" : result.error).toContain("keine verschlüsselte Verbindung");
  });

  it("andere Ablehnung: allgemeiner Code, die Antwort roh dahinter", async () => {
    server.replies.rcpt = "550 5.1.1 No such user";
    expect(await send(server.port)).toEqual({
      ok: false,
      code: 550,
      error: "SMTP 550 5.1.1 No such user",
      messageCode: "smtp_rejected",
      detail: "550 5.1.1 No such user",
    });
  });

  it("Server nicht erreichbar: eigener Code, die Meldung des Netzes roh dahinter", async () => {
    const port = server.port;
    await server.close();
    const result = await send(port);
    expect(result).toMatchObject({ ok: false, code: null, messageCode: "smtp_unreachable" });
    if (result.ok) throw new Error("erwartet: Fehler");
    expect(result.detail).toContain("ECONNREFUSED");
    expect(result.detail).toBe(result.error);
    server = await startSmtpServer();
  });
});

describe("Testmail ohne STARTTLS", () => {
  it("meldet den eigenen Code, die Antwort des Servers roh dahinter", async () => {
    const t = await testDir("stored-error-codes-starttls");
    const smtp = await startSmtpServer();
    const db = openDb(`${t.dir}/abgeholt.db`);
    try {
      // Der echte Versand mit STARTTLS: der Testserver bietet es nicht an
      const service = createService({
        db,
        dataDir: t.dir,
        recipes: new Map(),
        cipher: await loadCipher(t.dir),
      });
      await service.saveSmtpSettings({
        source: "own",
        host: "127.0.0.1",
        port: smtp.port,
        user: USER,
        password: PASSWORD,
      });
      await expect(service.testSmtp()).rejects.toMatchObject({
        messageCode: "smtp_starttls_missing",
        detail: "502 5.5.2 Command not recognized",
      });
    } finally {
      db.$client.close();
      await smtp.close();
      await t.cleanup();
    }
  });
});
