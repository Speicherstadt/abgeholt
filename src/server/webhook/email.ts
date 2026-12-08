/**
 * Ein Zustellversuch per E-Mail: eine Mail je Rechnung, die Datei als Anhang, Platzhalter in Betreff und Text.
 * Sagt wie attemptDelivery (deliver.ts), ob der Versuch zählt, wiederholt wird oder endgültig scheitert.
 */
import { contentTypes } from "../../recipe/file-kind.ts";
import type { OutgoingMail, SendResult } from "../smtp.ts";
import type { AttemptResult, DeliveryFile } from "./deliver.ts";
import { type PlaceholderValues, render } from "./template.ts";

export interface EmailTarget {
  from: string;
  to: string;
  subject: string;
  text: string;
}

export async function attemptEmailDelivery(
  target: EmailTarget,
  file: DeliveryFile,
  values: PlaceholderValues,
  send: (mail: OutgoingMail) => Promise<SendResult>,
): Promise<AttemptResult> {
  const result = await send({
    from: target.from,
    to: target.to,
    subject: render(target.subject, values),
    text: render(target.text, values),
    attachment: {
      filename: file.filename,
      content: file.bytes,
      contentType: contentTypes[file.kind],
    },
  });
  if (result.ok) return { outcome: "sent", status: 250 };
  const { error, messageCode, detail } = result;
  const reason = { error, messageCode, ...(detail === undefined ? {} : { detail }) };
  // Vorübergehend (4xx) und Netzfehler werden wiederholt, dauerhaft (5xx) nicht; RFC 5321, Abschnitt 4.2.1
  if (result.code === null || result.code < 500) {
    return { outcome: "retry", status: result.code, ...reason };
  }
  return { outcome: "failed", status: result.code, ...reason };
}
