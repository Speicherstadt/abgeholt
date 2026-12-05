/** Postfach für Einmalcodes (verschlüsselt). Teil von createService (../service.ts). */
import { eq } from "drizzle-orm";
import { settings } from "../db/schema.ts";
import { isMailboxAuthRefused, type MailSettings, testMailbox } from "../mail.ts";
import { type Ctx, ServiceError } from "./context.ts";

export async function loadMailSettings(c: Ctx): Promise<MailSettings | null> {
  const { db, cipher } = c;
  const row = db.select().from(settings).where(eq(settings.key, "mail")).get();
  if (!row) return null;
  const v = await cipher.decrypt(row.valueCiphertext);
  return {
    host: v.host ?? "",
    port: Number(v.port),
    user: v.user ?? "",
    password: v.password ?? "",
    folder: v.folder || "INBOX",
  };
}

/** Einstellungen ohne Passwort, für die Oberfläche */
export async function getMailSettings(c: Ctx) {
  const mail = await loadMailSettings(c);
  if (!mail) return null;
  const { password, ...rest } = mail;
  return { ...rest, hasPassword: password !== "" };
}

export async function saveMailSettings(
  c: Ctx,
  input: {
    host: string;
    port: number;
    user: string;
    password?: string;
    folder?: string;
  },
) {
  const { db, cipher, iso } = c;
  const current = await loadMailSettings(c);
  const password = input.password || current?.password || "";
  if (!password) throw new ServiceError(400, "mailbox_password_missing", "Passwort fehlt");
  const value = {
    host: input.host.trim(),
    port: String(input.port),
    user: input.user.trim(),
    password,
    folder: input.folder?.trim() || "INBOX",
  };
  db.insert(settings)
    .values({ key: "mail", valueCiphertext: await cipher.encrypt(value), updatedAt: iso() })
    .onConflictDoUpdate({
      target: settings.key,
      set: { valueCiphertext: await cipher.encrypt(value), updatedAt: iso() },
    })
    .run();
  return getMailSettings(c);
}

export function deleteMailSettings(c: Ctx) {
  const { db } = c;
  db.delete(settings).where(eq(settings.key, "mail")).run();
}

export async function testMail(c: Ctx) {
  const { options } = c;
  const mail = await loadMailSettings(c);
  if (!mail) throw new ServiceError(400, "mailbox_missing", "Kein Postfach hinterlegt");
  try {
    return await (options.testMailbox ?? testMailbox)(mail);
  } catch (error) {
    if (isMailboxAuthRefused(error))
      throw new ServiceError(400, "mailbox_auth_refused", (error as Error).message);
    const message = error instanceof Error ? error.message : String(error);
    throw new ServiceError(400, "mailbox_test_failed", message, { detail: message });
  }
}
