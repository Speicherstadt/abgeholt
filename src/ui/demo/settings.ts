/** Einstellungen in der Demo (Postfach, Versand per E-Mail, Fenster, Zeitplan, Zugang); Neuladen setzt sie zurück. */
import type { MailSettings, SmtpSettings } from "../api.ts";
import { DemoError, type Route } from "./route.ts";

let mail: MailSettings | null = null;
let smtp: SmtpSettings | null = null;

// i18n-ignore: Hostnamen der Anbieter
const presets = {
  gmail: { host: "imap.gmail.com", port: 993, smtp: { host: "smtp.gmail.com", port: 465 } },
  gmx: { host: "imap.gmx.net", port: 993, smtp: { host: "mail.gmx.net", port: 587 } },
  webde: { host: "imap.web.de", port: 993, smtp: { host: "smtp.web.de", port: 587 } },
  posteo: { host: "posteo.de", port: 993, smtp: { host: "posteo.de", port: 465 } },
  mailboxorg: {
    host: "imap.mailbox.org",
    port: 993,
    smtp: { host: "smtp.mailbox.org", port: 465 },
  },
};

const refuse = (message: string) => () => {
  throw new DemoError(message);
};

export const settingsRoutes: Route[] = [
  ["GET", /^\/settings\/mail$/, () => ({ data: mail, presets })],
  [
    "PUT",
    /^\/settings\/mail$/,
    (_, b) =>
      (mail = {
        host: String(b.host),
        port: Number(b.port),
        user: String(b.user),
        folder: String(b.folder || "INBOX"),
        hasPassword: true,
      }),
  ],
  [
    "DELETE",
    /^\/settings\/mail$/,
    () => {
      mail = null;
    },
  ],
  ["POST", /^\/settings\/mail\/test$/, () => ({ messages: 42 })],
  ["GET", /^\/settings\/smtp$/, () => ({ data: smtp })],
  [
    "PUT",
    /^\/settings\/smtp$/,
    (_, b) => {
      const own = b.source === "own";
      if (!own && !mail) throw new DemoError("Erst das Postfach für Einmalcodes einrichten");
      smtp = {
        source: own ? "own" : "mailbox",
        host: String(b.host),
        port: Number(b.port),
        user: own ? String(b.user) : (mail?.user ?? ""),
        hasPassword: true,
      };
      return smtp;
    },
  ],
  [
    "DELETE",
    /^\/settings\/smtp$/,
    () => {
      smtp = null;
    },
  ],
  ["POST", /^\/settings\/smtp\/test$/, refuse("In der Demo werden keine Mails gesendet")],
  ["GET", /^\/settings\/window$/, () => ({ open: "app", browser: null, local: true })],
  ["PUT", /^\/settings\/window$/, refuse("In der Demo öffnet sich die Oberfläche im Browser")],
  ["GET", /^\/settings\/schedule$/, () => ({ enabled: false, time: "07:00", lastRun: null })],
  ["PUT", /^\/settings\/schedule$/, refuse("In der Demo läuft nichts automatisch")],
  ["GET", /^\/settings\/access$/, () => ({ enabled: false, tokens: [], calls: [] })],
  ["PUT", /^\/settings\/access$/, refuse("In der Demo gibt es keinen Zugang für KI-Assistenten")],
  ["POST", /^\/settings\/access\/tokens$/, refuse("In der Demo gibt es keine API-Tokens")],
];

/** Für resetDemo */
export function resetSettings() {
  mail = null;
  smtp = null;
}
