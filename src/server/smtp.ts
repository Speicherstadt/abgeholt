/**
 * Versand per SMTP (nodemailer) für das Weitergabe-Ziel „E-Mail“. Wie das Postfach in mail.ts ohne Logger und
 * Debug: Befehle, Antworten und Zugangsdaten landen in keinem Protokoll. Ein Fehler trägt nur den Antwortcode und
 * den Antworttext des Servers (oder die Art des Netzfehlers), nie Benutzer oder Passwort.
 */
import { smtpOptions } from "@speicherstadt/mail/smtp";
import { createTransport } from "nodemailer";

export interface SmtpSettings {
  host: string;
  port: number;
  user: string;
  /** Leer bei einem Microsoft-Konto: dort meldet das Access-Token an */
  password: string;
  /** Access-Token eines mit Microsoft verbundenen Kontos (XOAUTH2), statt des Passworts */
  accessToken?: string;
}

export interface OutgoingMail {
  from: string;
  to: string;
  subject: string;
  text: string;
  attachment?: { filename: string; content: Uint8Array; contentType: string };
}

/** Ergebnis eines Versands: bei einem Fehler der SMTP-Antwortcode (null bei Netz- oder TLS-Fehlern) und die Meldung */
export type SendResult =
  | { ok: true }
  | {
      ok: false;
      code: number | null;
      error: string;
      /** Microsoft hat das Token abgelehnt (535 mit OAuth, #85): die rohe Antwort des Servers, für einen eigenen Code */
      microsoftRefused?: string;
    };

/** Satz zu 535 bei einem mit Microsoft verbundenen Konto: Token abgelehnt oder SMTP AUTH für das Postfach aus (5.7.139) */
export const MICROSOFT_SMTP_REFUSED =
  "Microsoft hat die Anmeldung zum Senden abgelehnt. Bitte das Konto unter Einstellungen → Abrufen → Postfach erneut verbinden; hilft das nicht, ist das Senden per SMTP für dieses Postfach bei Microsoft abgeschaltet";

/** Nur für Tests: ohne TLS an einen lokalen Testserver */
interface TransportOptions {
  plain?: boolean;
}

/**
 * Ein verständlicher Satz vor Antworten, bei denen die Person selbst etwas ändern muss (RFC 4954, Abschnitt 6):
 * 534 5.7.9 will ein App-Passwort (etwa Gmail mit Bestätigung in zwei Schritten), 535 lehnt die Anmeldung ab.
 */
function explain(code: number, response: string): string | null {
  if (code === 534 && /5\.7\.9|application-specific password/i.test(response)) {
    return "Der Anbieter verlangt ein App-Passwort statt deines normalen Passworts. Leg es in deinem Konto beim Anbieter an und trag es hier ein";
  }
  if (code === 535) {
    return "Benutzername oder Passwort wurden abgelehnt. Prüf den Zugang in den Einstellungen";
  }
  return null;
}

/** Fehler von nodemailer auf Code und Antwort des Servers zurückführen; nodemailer nimmt keine Zugangsdaten in die Meldung auf */
function failure(error: unknown, oauth: boolean): SendResult {
  const e = error as { responseCode?: number; response?: string; code?: string; message?: string };
  const hasCode = typeof e.responseCode === "number" && e.responseCode > 0;
  const response = (e.response ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
  // ETLS: STARTTLS abgelehnt oder TLS-Aufbau gescheitert; die Meldung von nodemailer sagt der Person nichts
  if (e.code === "ETLS") {
    const answer = hasCode ? ` (Antwort des Servers: ${response || e.responseCode})` : "";
    return {
      ok: false,
      code: hasCode ? (e.responseCode as number) : null,
      error: `Der Server bietet keine verschlüsselte Verbindung an. Prüf Server und Port: 465 verschlüsselt von Anfang an, andere Ports (meist 587) brauchen STARTTLS${answer}`,
    };
  }
  if (hasCode) {
    const raw = `SMTP ${response || e.responseCode}`;
    // Mit Microsoft verbunden (#85): Token abgelehnt oder SMTP AUTH aus (5.7.139, learn.microsoft.com/en-us/exchange/
    // clients-and-mobile-in-exchange-online/authenticated-client-smtp-submission); eigener Code für die Oberfläche
    if (e.responseCode === 535 && oauth) {
      return {
        ok: false,
        code: 535,
        error: `${MICROSOFT_SMTP_REFUSED} (${raw})`,
        microsoftRefused: raw,
      };
    }
    const explanation = explain(e.responseCode as number, response);
    return {
      ok: false,
      code: e.responseCode as number,
      error: explanation ? `${explanation} (${raw})` : raw,
    };
  }
  const kind = e.code ? `${e.code}: ` : "";
  return { ok: false, code: null, error: `${kind}${e.message ?? String(error)}`.slice(0, 500) };
}

/** Transportoptionen für nodemailer: 465 mit TLS von Anfang an, sonst verbindliches STARTTLS (plain nur in Tests) */
export function smtpTransportOptions(settings: SmtpSettings, options: TransportOptions = {}) {
  return {
    ...smtpOptions(
      {
        host: settings.host,
        port: settings.port,
        security: options.plain ? "none" : settings.port === 465 ? "tls" : "starttls",
        user: settings.user,
        password: settings.password,
        // Mit Microsoft verbunden (#85): das Paket setzt OAuth2 mit dem Token, ohne Passwort
        ...(settings.accessToken ? { accessToken: settings.accessToken } : {}),
      },
      { connectMs: 30_000, socketMs: 60_000 },
    ),
    // Gruß (EHLO) ohne Rechnernamen: der Anbieter schreibt ihn in den Received-Header, die Empfängerin sähe ihn.
    // Wie Thunderbird (mail.smtpserver.default.hello_argument) mit der Adressangabe nach RFC 5321, Abschnitt 4.1.3
    name: "[127.0.0.1]",
    debug: false,
    transactionLog: false,
    // Anhänge kommen nur als Bytes; keine Datei- oder URL-Zugriffe über Felder der Mail
    disableFileAccess: true,
    disableUrlAccess: true,
  };
}

/** Schickt eine Mail; wirft nicht, sondern meldet den Fehler im Ergebnis. */
export async function sendMail(
  settings: SmtpSettings,
  mail: OutgoingMail,
  options: TransportOptions = {},
): Promise<SendResult> {
  const transport = createTransport(smtpTransportOptions(settings, options));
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
    return failure(error, Boolean(settings.accessToken));
  } finally {
    transport.close();
  }
}

/** Grobe Prüfung einer Adresse: ein @, keine Leerzeichen, keine Spitzklammern oder Kommas (genau eine Adresse) */
export const isAddress = (text: string) => /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(text);
