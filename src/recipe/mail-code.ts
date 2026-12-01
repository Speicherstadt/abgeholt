/**
 * Einmalcodes aus E-Mails: Ein Portal schickt beim Anmelden einen Code per Mail; Abgeholt liest ihn
 * aus dem hinterlegten Postfach, statt den Nutzer zu fragen. Ohne Netz und ohne IMAP: die Quelle
 * der Mails kommt von außen (server/mail.ts), damit sich das hier ohne Postfach testen lässt.
 */

export interface MailCodeOptions {
  /** Absender (Adresse oder Teil davon, ohne Groß-/Kleinschreibung), z. B. "noreply@github.com" */
  from?: string;
  /** Muss im Betreff vorkommen */
  subject?: RegExp;
  /** Wie der Code aussieht; Vorgabe: 4 bis 8 Ziffern, als eigenes Wort */
  pattern?: RegExp;
  /** Frage im Dialog, falls kein Postfach hinterlegt ist oder keine Mail kommt */
  label: string;
  /** Wie lange auf die Mail gewartet wird; Vorgabe 120 s */
  timeoutMs?: number;
}

export interface MailMessage {
  from: string;
  subject: string;
  /** Eingang beim Server */
  date: Date;
  text: string;
}

/** Liefert die Mails, die seit `since` eingegangen sind (neueste zuerst genügt nicht: die Reihenfolge prüft waitForCode). */
export type MailSource = (since: Date, signal: AbortSignal) => Promise<MailMessage[]>;

export const DEFAULT_PATTERN = /(?<![\d-])\d{4,8}(?![\d-])/;

/** Der Code in einer Mail, oder null. Betreffzeile zuerst: dort steht er oft allein. */
export function extractCode(
  message: Pick<MailMessage, "subject" | "text">,
  pattern = DEFAULT_PATTERN,
): string | null {
  for (const text of [message.subject, message.text]) {
    const match = text.match(pattern);
    if (match) return match[1] ?? match[0];
  }
  return null;
}

function matches(message: MailMessage, options: MailCodeOptions): boolean {
  if (options.from && !message.from.toLowerCase().includes(options.from.toLowerCase()))
    return false;
  if (options.subject && !options.subject.test(message.subject)) return false;
  return true;
}

/**
 * Wartet auf eine neue Mail, die zu `options` passt, und liefert ihren Code; null nach Ablauf der
 * Zeit. `since` ist der Zeitpunkt, ab dem eine Mail als neu gilt (etwas vor dem Absenden, weil die
 * Uhren von Server und Abgeholt auseinandergehen können).
 */
export async function waitForCode(
  source: MailSource,
  options: MailCodeOptions,
  {
    since,
    signal,
    intervalMs = 5000,
    now = () => Date.now(),
    sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)),
  }: {
    since: Date;
    signal: AbortSignal;
    intervalMs?: number;
    now?: () => number;
    sleep?: (ms: number) => Promise<unknown>;
  },
): Promise<string | null> {
  const deadline = now() + (options.timeoutMs ?? 120_000);
  while (!signal.aborted) {
    const messages = (await source(since, signal))
      .filter((m) => m.date >= since && matches(m, options))
      .sort((a, b) => b.date.getTime() - a.date.getTime());
    for (const message of messages) {
      const code = extractCode(message, options.pattern);
      if (code) return code;
    }
    if (now() >= deadline) return null;
    await sleep(intervalMs);
  }
  return null;
}
