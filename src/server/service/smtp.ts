/**
 * Zugang zum Senden per E-Mail (SMTP), eine Einstellung für alle E-Mail-Ziele, verschlüsselt wie das Postfach für
 * Einmalcodes. Mit „mailbox“ gelten Benutzer und Passwort des Postfachs (gelesen, nicht kopiert: ein neues Passwort
 * trägt man nur dort ein); Server und Port stehen immer hier. Teil von createService (../service.ts).
 */
import { eq } from "drizzle-orm";
import { settings } from "../db/schema.ts";
import { isAddress, type SmtpSettings, sendMail } from "../smtp.ts";
import { type Ctx, ServiceError } from "./context.ts";
import { loadMailSettings } from "./mail.ts";

const KEY = "smtp";

type Source = "mailbox" | "own";

export type SmtpInput =
  | { source: "mailbox"; host: string; port: number }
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
  return { host: stored.host, port: stored.port, user: mailbox.user, password: mailbox.password };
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

/** Einstellung ohne Passwort, für die Oberfläche; beim Postfach-Zugang Benutzer und Passwort-Stand von dort */
export async function getSmtpSettings(c: Ctx) {
  const stored = await loadStored(c);
  if (!stored) return null;
  const mailbox = stored.source === "mailbox" ? await loadMailSettings(c) : null;
  return {
    source: stored.source,
    host: stored.host,
    port: stored.port,
    user: stored.source === "own" ? stored.user : (mailbox?.user ?? ""),
    hasPassword: stored.source === "own" ? stored.password !== "" : Boolean(mailbox?.password),
  };
}

export async function saveSmtpSettings(c: Ctx, input: SmtpInput) {
  const { db, cipher, iso } = c;
  const base = { source: input.source, host: input.host.trim(), port: String(input.port) };
  let value: Record<string, string>;
  if (input.source === "mailbox") {
    if (!(await loadMailSettings(c))) {
      throw new ServiceError(400, "Erst das Postfach für Einmalcodes einrichten");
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
