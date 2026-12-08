/**
 * Postfach für Einmalcodes per IMAP (imapflow). Öffnet den Ordner nur lesend, liest nur die
 * neuesten Mails und ändert nichts (keine Flags, nichts löschen).
 */
import { errorText } from "@speicherstadt/mail";
import { imapOptions } from "@speicherstadt/mail/imap";
import { ImapFlow } from "imapflow";
import PostalMime from "postal-mime";
import type { MailMessage, MailSource } from "../recipe/mail-code.ts";

export interface MailSettings {
  host: string;
  port: number;
  user: string;
  /** Leer bei einem Microsoft-Konto: dort meldet das Access-Token an */
  password: string;
  /** Access-Token eines mit Microsoft verbundenen Kontos (XOAUTH2), statt des Passworts */
  accessToken?: string;
  /** Ordner, in dem die Codes ankommen; Vorgabe INBOX */
  folder: string;
}

/** Höchstens so viele der neuesten Mails je Abfrage; Codes sind immer ganz oben */
const NEWEST = 20;
/** Größere Mails sind keine Code-Mails */
const MAX_BYTES = 512 * 1024;

/** Fehler, wenn das Postfach die Anmeldung ablehnt; der Test des Postfachs gibt ihm einen eigenen Code. */
export const mailboxAuthRefused = (message = "Anmeldung am Postfach abgelehnt") =>
  Object.assign(new Error(message), { authenticationFailed: true });

/** Microsoft lehnt das Access-Token am Postfach ab (#85) */
export const MICROSOFT_MAILBOX_REFUSED =
  "Microsoft hat die Anmeldung am Postfach abgelehnt. Mögliche Gründe: Die Adresse ist nicht genau das Konto, mit dem du dich bei Microsoft angemeldet hast; bei Outlook.com ist IMAP aus (outlook.com → Einstellungen → E-Mail → Weiterleitung und IMAP); bei Microsoft 365 hat der Admin IMAP für das Postfach nicht eingeschaltet. Sonst verbinde das Konto erneut";

export const isMailboxAuthRefused = (error: unknown) =>
  error instanceof Error &&
  (error as { authenticationFailed?: boolean }).authenticationFailed === true;

/** Verbindungsoptionen für ImapFlow: 993 mit TLS von Anfang an, sonst verbindliches STARTTLS */
export function imapClientOptions(settings: MailSettings) {
  return {
    ...imapOptions({
      host: settings.host,
      port: settings.port,
      security: settings.port === 993 ? "tls" : "starttls",
      user: settings.user,
      password: settings.password,
      // Mit Microsoft verbunden (#85): das Paket meldet sich mit dem Token per OAuth an, ohne Passwort
      ...(settings.accessToken ? { accessToken: settings.accessToken } : {}),
    }),
    emitLogs: false,
  };
}

async function connect(settings: MailSettings): Promise<ImapFlow> {
  const client = new ImapFlow(imapClientOptions(settings));
  try {
    await client.connect();
  } catch (error) {
    if ((error as { authenticationFailed?: boolean } | null | undefined)?.authenticationFailed)
      throw settings.accessToken
        ? mailboxAuthRefused(MICROSOFT_MAILBOX_REFUSED)
        : mailboxAuthRefused();
    throw new Error(errorText(error));
  }
  return client;
}

/** Quelle für waitForCode: die Mails des Ordners seit `since`. */
export function imapSource(settings: MailSettings): MailSource {
  return async (since) => {
    const client = await connect(settings);
    try {
      const box = await client.mailboxOpen(settings.folder || "INBOX", { readOnly: true });
      if (box.exists === 0) return [];
      // SINCE vergleicht nur Tage; das genaue Datum prüft waitForCode
      const day = new Date(since.getTime() - 24 * 3600_000);
      const found = await client.search({ since: day }, { uid: true });
      const uids = (found || []).slice(-NEWEST);
      if (uids.length === 0) return [];
      const messages: MailMessage[] = [];
      for await (const message of client.fetch(
        uids,
        { uid: true, internalDate: true, size: true, source: { maxLength: MAX_BYTES } },
        { uid: true },
      )) {
        if (!message.source || (message.size ?? 0) > MAX_BYTES) continue;
        const parsed = await PostalMime.parse(message.source);
        const text =
          parsed.text ?? (parsed.html ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ");
        messages.push({
          from: `${parsed.from?.name ?? ""} <${parsed.from?.address ?? ""}>`,
          subject: parsed.subject ?? "",
          date:
            message.internalDate instanceof Date
              ? message.internalDate
              : new Date(message.internalDate ?? 0),
          text,
        });
      }
      return messages;
    } finally {
      await client.logout().catch(() => {});
    }
  };
}

/** Prüft die Einstellungen: anmelden und den Ordner öffnen. */
export async function testMailbox(settings: MailSettings): Promise<{ messages: number }> {
  const client = await connect(settings);
  try {
    const box = await client.mailboxOpen(settings.folder || "INBOX", { readOnly: true });
    return { messages: box.exists };
  } finally {
    await client.logout().catch(() => {});
  }
}

/**
 * Vorbelegte Server bekannter Anbieter (wie in Haben), zum Abholen der Codes (IMAP) und zum Senden (`smtp`);
 * Gmail, GMX und web.de brauchen ein App-Passwort bzw. freigeschaltetes IMAP. SMTP nach den Hilfeseiten der Anbieter
 * (Stand 12/2026): Gmail knowledge.workspace.google.com/admin/gmail/send-email-from-a-printer-scanner-or-app,
 * GMX hilfe.gmx.net/pop-imap/imap/imap-serverdaten.html, web.de hilfe.web.de/pop-imap/imap/imap-serverdaten.html,
 * Posteo posteo.de/en/help/how-do-i-set-up-posteo-in-an-email-client-pop3-imap-and-smtp,
 * mailbox.org kb.mailbox.org/en/private/e-mail/e-mail-configuration/. Wo die Seite 587 mit STARTTLS als Vorgabe
 * nennt, steht 587, sonst 465 (TLS von Anfang an). Microsoft (Outlook.com und Microsoft 365) meldet sich nur mit
 * „Mit Microsoft verbinden“ an, nie mit Passwort (#85); IMAP und SMTP nach
 * support.microsoft.com/en-us/office/pop-imap-and-smtp-settings-for-outlook-com-d088b986-291d-42b8-9564-9c414e2aa040,
 * der Server zum Senden hängt an der Adresse (microsoftSmtpServer).
 */
export const mailPresets = {
  gmail: { host: "imap.gmail.com", port: 993, smtp: { host: "smtp.gmail.com", port: 465 } },
  gmx: { host: "imap.gmx.net", port: 993, smtp: { host: "mail.gmx.net", port: 587 } },
  webde: { host: "imap.web.de", port: 993, smtp: { host: "smtp.web.de", port: 587 } },
  posteo: { host: "posteo.de", port: 993, smtp: { host: "posteo.de", port: 465 } },
  mailboxorg: {
    host: "imap.mailbox.org",
    port: 993,
    smtp: { host: "smtp.mailbox.org", port: 465 },
  },
  microsoft: {
    host: "outlook.office365.com",
    port: 993,
    smtp: { host: "smtp-mail.outlook.com", port: 587 },
  },
} as const;

/** IMAP-Server von Microsoft: wer ihn wählt, verbindet das Konto, statt ein Passwort einzugeben */
export const isMicrosoftHost = (imapHost: string) =>
  imapHost.trim().toLowerCase() === mailPresets.microsoft.host;

/**
 * Server zum Senden eines Microsoft-Kontos: Private Adressen (Outlook.com, Hotmail, Live, MSN) senden über
 * smtp-mail.outlook.com (Hilfeseite zu Outlook.com), Konten von Microsoft 365 über smtp.office365.com
 * (learn.microsoft.com/en-us/exchange/client-developer/legacy-protocols/how-to-authenticate-an-imap-pop-smtp-application-by-using-oauth).
 * Die Oberfläche (src/ui/smtp-form.ts) hat dieselbe Regel.
 */
export function microsoftSmtpServer(address: string): { host: string; port: number } {
  const personal = /@(outlook|hotmail|live)\.[a-z.]+$|@(msn|windowslive|passport)\.com$/i.test(
    address.trim(),
  );
  return personal ? { ...mailPresets.microsoft.smtp } : { host: "smtp.office365.com", port: 587 };
}

/**
 * SMTP-Server der Vorlage, deren IMAP-Server das Postfach nutzt; ohne passende Vorlage nichts (nicht raten). Bei
 * Microsoft entscheidet die Adresse des Postfachs (`user`).
 */
export function smtpPresetFor(
  imapHost: string,
  user = "",
): { host: string; port: number } | undefined {
  if (isMicrosoftHost(imapHost)) return microsoftSmtpServer(user);
  const host = imapHost.trim().toLowerCase();
  return Object.values(mailPresets).find((p) => p.host === host)?.smtp;
}
