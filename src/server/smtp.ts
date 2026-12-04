/**
 * Versand per SMTP (nodemailer) für das Weitergabe-Ziel „E-Mail“. Wie das Postfach in mail.ts ohne Logger und
 * Debug: Befehle, Antworten und Zugangsdaten landen in keinem Protokoll. Ein Fehler trägt nur den Antwortcode und
 * den Antworttext des Servers (oder die Art des Netzfehlers), nie Benutzer oder Passwort.
 */
import { createTransport } from "nodemailer";

export interface SmtpSettings {
  host: string;
  port: number;
  user: string;
  password: string;
}

export interface OutgoingMail {
  from: string;
  to: string;
  subject: string;
  text: string;
  attachment?: { filename: string; content: Uint8Array; contentType: string };
}

/** Ergebnis eines Versands: bei einem Fehler der SMTP-Antwortcode (null bei Netz- oder TLS-Fehlern) und die Meldung */
export type SendResult = { ok: true } | { ok: false; code: number | null; error: string };

/** Nur für Tests: ohne TLS an einen lokalen Testserver */
interface TransportOptions {
  plain?: boolean;
}

/** Fehler von nodemailer auf Code und Antwort des Servers zurückführen; nodemailer nimmt keine Zugangsdaten in die Meldung auf */
function failure(error: unknown): SendResult {
  const e = error as { responseCode?: number; response?: string; code?: string; message?: string };
  if (typeof e.responseCode === "number" && e.responseCode > 0) {
    const response = (e.response ?? "").replace(/\s+/g, " ").trim().slice(0, 500);
    return { ok: false, code: e.responseCode, error: `SMTP ${response || e.responseCode}` };
  }
  const kind = e.code ? `${e.code}: ` : "";
  return { ok: false, code: null, error: `${kind}${e.message ?? String(error)}`.slice(0, 500) };
}

/** Schickt eine Mail; wirft nicht, sondern meldet den Fehler im Ergebnis. */
export async function sendMail(
  settings: SmtpSettings,
  mail: OutgoingMail,
  options: TransportOptions = {},
): Promise<SendResult> {
  const transport = createTransport({
    host: settings.host,
    port: settings.port,
    // 465: TLS von Anfang an; sonst STARTTLS, und ohne STARTTLS keine Verbindung (wie beim Postfach)
    secure: !options.plain && settings.port === 465,
    requireTLS: !options.plain && settings.port !== 465,
    ignoreTLS: options.plain,
    auth: { user: settings.user, pass: settings.password },
    logger: false,
    debug: false,
    transactionLog: false,
    // Anhänge kommen nur als Bytes; keine Datei- oder URL-Zugriffe über Felder der Mail
    disableFileAccess: true,
    disableUrlAccess: true,
    connectionTimeout: 30_000,
    greetingTimeout: 30_000,
    socketTimeout: 60_000,
  });
  try {
    await transport.sendMail({
      from: mail.from,
      to: mail.to,
      // Ein Zeilenumbruch im Betreff (etwa aus dem Titel einer Rechnung) gehört nicht in einen Header
      subject: mail.subject.replace(/[\r\n]+/g, " "),
      text: mail.text,
      attachments: mail.attachment
        ? [
            {
              filename: mail.attachment.filename,
              content: Buffer.from(mail.attachment.content),
              contentType: mail.attachment.contentType,
            },
          ]
        : [],
    });
    return { ok: true };
  } catch (error) {
    return failure(error);
  } finally {
    transport.close();
  }
}

/** Grobe Prüfung einer Adresse: ein @, keine Leerzeichen, keine Spitzklammern oder Kommas (genau eine Adresse) */
export const isAddress = (text: string) => /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(text);
