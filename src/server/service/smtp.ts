/**
 * Zugang zum Senden per E-Mail (SMTP), eine Einstellung für alle E-Mail-Ziele, verschlüsselt wie das Postfach für
 * Einmalcodes. Mit „mailbox“ gelten Benutzer und Passwort des Postfachs (gelesen, nicht kopiert: ein neues Passwort
 * trägt man nur dort ein). Der Server zum Senden folgt dann der Anbieter-Vorlage des Postfachs (mailPresets); nur bei
 * einem Postfach ohne Vorlage gilt der hier gespeicherte Server. Teil von createService (../service.ts).
 */
import { eq } from "drizzle-orm";
import { settings } from "../db/schema.ts";
import { smtpPresetFor } from "../mail.ts";
import { isAddress, type SmtpSettings, sendMail } from "../smtp.ts";
import { type Ctx, ServiceError } from "./context.ts";
import { loadMailSettings } from "./mail.ts";

const KEY = "smtp";

type Source = "mailbox" | "own";

export type SmtpInput =
  | { source: "mailbox"; host?: string; port?: number }
  | { source: "own"; host: string; port: number; user: string; password?: string };

async function loadStored(c: Ctx) {
  const row = c.db.select().from(settings).where(eq(settings.key, KEY)).get();
  if (!row) return null;
  const v = await c.cipher.decrypt(row.valueCiphertext);
  return {
    source: (v.source === "mailbox" ? "mailbox" : "own") as Source,
    host: v.host ?? "",
    port: Number(v.port),
    user: v.user ?? "",
    password: v.password ?? "",
  };
}

/** Der Zugang zum Senden mit Benutzer und Passwort; wirft, wenn er fehlt. */
export async function resolveSmtp(c: Ctx): Promise<SmtpSettings> {
  const stored = await loadStored(c);
  if (!stored) throw new ServiceError(400, "Versand per E-Mail ist nicht eingerichtet");
  if (stored.source === "own") {
    const { host, port, user, password } = stored;
    return { host, port, user, password };
  }
  const mailbox = await loadMailSettings(c);
  if (!mailbox) {
    throw new ServiceError(
      400,
      "Der Versand nutzt den Zugang des Postfachs für Einmalcodes, aber es ist keins eingerichtet",
    );
  }
  const server = smtpPresetFor(mailbox.host) ?? { host: stored.host, port: stored.port };
  if (!server.host) {
    throw new ServiceError(400, "Server zum Senden fehlt: Trag ihn unter Weitergabe ein");
  }
  return { ...server, user: mailbox.user, password: mailbox.password };
}

/** Absender einer Mail: der abweichende des Ziels, sonst die Adresse des Zugangs. */
export function senderFor(smtp: SmtpSettings, from: string | null | undefined): string {
  const sender = from?.trim() || smtp.user;
  if (!isAddress(sender)) {
    throw new ServiceError(
      400,
      "Kein Absender: Der Benutzer des Zugangs ist keine E-Mail-Adresse; trag am Ziel einen Absender ein",
    );
  }
  return sender;
}

/**
 * Einstellung ohne Passwort, für die Oberfläche. Beim Postfach-Zugang Benutzer und Passwort-Stand von dort und der
 * Server, mit dem tatsächlich gesendet wird (`serverFromMailbox`: aus der Vorlage des Postfachs).
 */
export async function getSmtpSettings(c: Ctx) {
  const stored = await loadStored(c);
  if (!stored) return null;
  if (stored.source === "own") {
    const { host, port, user, password } = stored;
    return {
      source: stored.source,
      host,
      port,
      user,
      hasPassword: password !== "",
      serverFromMailbox: false,
    };
  }
  const mailbox = await loadMailSettings(c);
  const preset = mailbox ? smtpPresetFor(mailbox.host) : undefined;
  return {
    source: stored.source,
    host: preset?.host ?? stored.host,
    port: preset?.port ?? stored.port,
    user: mailbox?.user ?? "",
    hasPassword: Boolean(mailbox?.password),
    serverFromMailbox: Boolean(preset),
  };
}

export async function saveSmtpSettings(c: Ctx, input: SmtpInput) {
  const { db, cipher, iso } = c;
  const base = {
    source: input.source,
    host: input.host?.trim() ?? "",
    port: input.port ? String(input.port) : "",
  };
  let value: Record<string, string>;
  if (input.source === "mailbox") {
    const mailbox = await loadMailSettings(c);
    if (!mailbox) throw new ServiceError(400, "Erst das Postfach für Einmalcodes einrichten");
    // Mit Vorlage folgt der Server dem Postfach; ohne Vorlage braucht es einen eigenen
    if (!smtpPresetFor(mailbox.host) && (!base.host || !base.port)) {
      throw new ServiceError(
        400,
        "Server zum Senden fehlt: Trag Server und Port deines Anbieters ein",
      );
    }
    value = base;
  } else {
    const current = await loadStored(c);
    const password = input.password || (current?.source === "own" ? current.password : "");
    if (!password) throw new ServiceError(400, "Passwort fehlt");
    value = { ...base, user: input.user.trim(), password };
  }
  const valueCiphertext = await cipher.encrypt(value);
  db.insert(settings)
    .values({ key: KEY, valueCiphertext, updatedAt: iso() })
    .onConflictDoUpdate({ target: settings.key, set: { valueCiphertext, updatedAt: iso() } })
    .run();
  return getSmtpSettings(c);
}

export function deleteSmtpSettings(c: Ctx) {
  c.db.delete(settings).where(eq(settings.key, KEY)).run();
}

/** Testmail an die eigene Adresse des Zugangs */
export async function testSmtp(c: Ctx) {
  const smtp = await resolveSmtp(c);
  const to = senderFor(smtp, null);
  const result = await (c.options.sendMail ?? sendMail)(smtp, {
    from: to,
    to,
    // Die Testmail geht an die Person selbst; der Server kennt die Sprache der Oberfläche nicht
    subject: "Abgeholt: Testmail / test email",
    text: "Der Versand per E-Mail funktioniert.\n\nSending by email works.\n",
  });
  if (!result.ok) throw new ServiceError(400, result.error);
  return { to };
}
