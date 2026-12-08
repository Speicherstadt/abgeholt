/**
 * Ein Zustellversuch: multipart/form-data-POST mit der Datei, wie die Webhook-Aktion von
 * Paperless-ngx. Sagt, ob der Versuch zählt, wiederholt wird oder endgültig scheitert.
 */
import { contentTypes, type FileKind } from "../../recipe/file-kind.ts";
import type { ServiceErrorCode } from "../service/error-codes.ts";
import { type PlaceholderValues, render } from "./template.ts";

export interface WebhookTarget {
  url: string;
  headers: Record<string, string>;
  fileField: string;
  params: Record<string, string>;
}

export interface DeliveryFile {
  bytes: Uint8Array;
  kind: FileKind;
  filename: string;
}

/**
 * Warum ein Versuch nicht zählt: die deutsche Meldung (`error`, gespeichert als `lastError`), ihr Code für die
 * Oberfläche mit den eingesetzten Werten und die rohe Antwort des Ziels (Issue #80)
 */
export interface AttemptError {
  error: string;
  messageCode?: ServiceErrorCode;
  params?: Record<string, string | number>;
  detail?: string;
}

export type AttemptResult =
  | { outcome: "sent"; status: number }
  | ({ outcome: "retry"; status: number | null } & AttemptError)
  | ({ outcome: "failed"; status: number } & AttemptError);

export async function attemptDelivery(
  target: WebhookTarget,
  file: DeliveryFile,
  values: PlaceholderValues,
  options: { fetch?: typeof fetch; timeoutMs?: number } = {},
): Promise<AttemptResult> {
  const url = render(target.url, values, encodeURIComponent);
  const headers = new Headers();
  for (const [name, value] of Object.entries(target.headers)) {
    headers.set(name, render(value, values));
  }
  const form = new FormData();
  for (const [name, value] of Object.entries(target.params)) {
    form.append(name, render(value, values));
  }
  form.append(
    target.fileField,
    new Blob([file.bytes as Uint8Array<ArrayBuffer>], { type: contentTypes[file.kind] }),
    file.filename,
  );

  let response: Response;
  try {
    response = await (options.fetch ?? fetch)(url, {
      method: "POST",
      headers,
      body: form,
      redirect: "error",
      signal: AbortSignal.timeout(options.timeoutMs ?? 60_000),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      outcome: "retry",
      status: null,
      error: message,
      messageCode: "delivery_webhook_unreachable",
      detail: message,
    };
  }
  const body = (await response.text().catch(() => "")).slice(0, 500);
  const { status } = response;
  // 409: Das Ziel hat die Datei schon (manche melden so dieselbe Datei unter anderer Referenz).
  // Erneutes Senden änderte nichts, die Zustellung ist damit erledigt.
  if ((status >= 200 && status < 300) || status === 409) return { outcome: "sent", status };
  const reason: AttemptError = {
    error: `HTTP ${status}${body ? `: ${body}` : ""}`,
    messageCode: "delivery_webhook_status",
    params: { status },
    ...(body ? { detail: body } : {}),
  };
  if (status === 408 || status === 425 || status === 429 || status >= 500) {
    return { outcome: "retry", status, ...reason };
  }
  return { outcome: "failed", status, ...reason };
}
