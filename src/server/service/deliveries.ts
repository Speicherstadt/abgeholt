/**
 * Zustellungen an die Ziele der Weitergabe (Webhook oder E-Mail) mit Wiederholung: ein Ablauf, eine Tabelle,
 * je Art ein Zustellversuch. Teil von createService (../service.ts).
 */
import { and, asc, desc, eq, inArray, lte } from "drizzle-orm";
import { accounts, deliveries, invoices, webhooks } from "../db/schema.ts";
import { type SmtpSettings, sendMail } from "../smtp.ts";
import { type AttemptResult, attemptDelivery, type DeliveryFile } from "../webhook/deliver.ts";
import { attemptEmailDelivery } from "../webhook/email.ts";
import type { PlaceholderValues } from "../webhook/template.ts";
import { type Ctx, retryDelaysMs, ServiceError } from "./context.ts";
import { getInvoiceFile, getInvoiceRow } from "./invoices.ts";
import { resolveSmtp, senderFor } from "./smtp.ts";

export function listDeliveries(
  c: Ctx,
  filter: {
    webhookId?: string;
    invoiceId?: string;
    status?: string;
    limit?: number;
  },
) {
  const { db } = c;
  return db
    .select({
      id: deliveries.id,
      webhookId: deliveries.webhookId,
      invoiceId: deliveries.invoiceId,
      status: deliveries.status,
      attempts: deliveries.attempts,
      nextAttemptAt: deliveries.nextAttemptAt,
      responseStatus: deliveries.responseStatus,
      lastError: deliveries.lastError,
      createdAt: deliveries.createdAt,
      deliveredAt: deliveries.deliveredAt,
      recipeId: invoices.recipeId,
      externalInvoiceId: invoices.invoiceId,
      date: invoices.date,
      /** Name des Kontos, damit die Liste „Amazon privat“ statt „amazon-de“ zeigt */
      accountName: accounts.name,
    })
    .from(deliveries)
    .innerJoin(invoices, eq(invoices.id, deliveries.invoiceId))
    .leftJoin(accounts, eq(accounts.id, invoices.accountId))
    .where(
      and(
        filter.webhookId ? eq(deliveries.webhookId, filter.webhookId) : undefined,
        filter.invoiceId ? eq(deliveries.invoiceId, filter.invoiceId) : undefined,
        filter.status
          ? eq(deliveries.status, filter.status as "pending" | "sent" | "failed")
          : undefined,
      ),
    )
    .orderBy(desc(deliveries.createdAt))
    .limit(filter.limit ?? 100)
    .all();
}

/** Gescheiterte oder wartende Zustellung sofort erneut versuchen. */
export async function retryDelivery(c: Ctx, id: string) {
  const { db, iso } = c;
  const row = db.select().from(deliveries).where(eq(deliveries.id, id)).get();
  if (!row) throw new ServiceError(404, "delivery_not_found", "Zustellung nicht gefunden");
  if (row.status === "sent")
    throw new ServiceError(409, "delivery_already_sent", "Schon zugestellt");
  db.update(deliveries)
    .set({ status: "pending", nextAttemptAt: iso() })
    .where(eq(deliveries.id, id))
    .run();
  await processDueDeliveries(c);
  return listDeliveries(c, {}).find((d) => d.id === id)!;
}

type Target = typeof webhooks.$inferSelect;

/** Ein Versuch je Art; der SMTP-Zugang wird je Durchlauf einmal gelesen (`smtp`) */
async function attempt(
  c: Ctx,
  target: Target,
  file: DeliveryFile,
  values: PlaceholderValues,
  smtp: () => Promise<SmtpSettings>,
): Promise<AttemptResult> {
  if (target.kind === "webhook") {
    return attemptDelivery(
      {
        url: target.url,
        headers: await c.cipher.decrypt(target.headersCiphertext),
        fileField: target.fileField,
        params: JSON.parse(target.params) as Record<string, string>,
      },
      file,
      values,
      { fetch: c.options.fetch },
    );
  }
  let settings: SmtpSettings;
  let from: string;
  try {
    settings = await smtp();
    from = senderFor(settings, target.emailFrom);
  } catch (error) {
    // Fehlt der Zugang, kann ihn jemand nachtragen: wie ein vorübergehender Fehler wiederholen
    return { outcome: "retry", status: null, error: (error as Error).message };
  }
  const send = c.options.sendMail ?? sendMail;
  return attemptEmailDelivery(
    {
      from,
      to: target.emailTo ?? "",
      subject: target.emailSubject ?? "",
      text: target.emailText ?? "",
    },
    file,
    values,
    (mail) => send(settings, mail),
  );
}

async function placeholderValues(c: Ctx, invoiceRowId: string) {
  const { db, recipes } = c;
  const invoice = getInvoiceRow(c, invoiceRowId);
  const account = invoice.accountId
    ? db
        .select({ name: accounts.name })
        .from(accounts)
        .where(eq(accounts.id, invoice.accountId))
        .get()
    : undefined;
  const file = await getInvoiceFile(c, invoice.id);
  const values: PlaceholderValues = {
    recipe: invoice.recipeId,
    recipe_name: recipes.get(invoice.recipeId)?.recipe.name ?? invoice.recipeId,
    account: account?.name ?? "",
    invoice_id: invoice.invoiceId,
    date: invoice.date,
    title: invoice.title ?? "",
    filename: file.filename,
  };
  return { file, values };
}

function record(c: Ctx, delivery: typeof deliveries.$inferSelect, result: AttemptResult) {
  const { db, now, iso } = c;
  const attempts = delivery.attempts + 1;
  if (result.outcome === "sent") {
    db.update(deliveries)
      .set({
        status: "sent",
        attempts,
        responseStatus: result.status,
        lastError: null,
        deliveredAt: iso(),
      })
      .where(eq(deliveries.id, delivery.id))
      .run();
    return;
  }
  const delay = retryDelaysMs[attempts - 1];
  const giveUp = result.outcome === "failed" || delay === undefined;
  db.update(deliveries)
    .set({
      status: giveUp ? "failed" : "pending",
      attempts,
      responseStatus: result.status,
      lastError: result.error,
      nextAttemptAt: giveUp
        ? delivery.nextAttemptAt
        : new Date(now().getTime() + delay).toISOString(),
    })
    .where(eq(deliveries.id, delivery.id))
    .run();
}

/** Die Zustellung, wenn es sie noch gibt und sie wartet und fällig ist; sonst undefined */
function stillDue(c: Ctx, id: string) {
  return c.db
    .select()
    .from(deliveries)
    .where(
      and(
        eq(deliveries.id, id),
        eq(deliveries.status, "pending"),
        lte(deliveries.nextAttemptAt, c.iso()),
      ),
    )
    .get();
}

/** Arbeitet fällige Zustellungen ab; läuft höchstens einmal gleichzeitig. */
export function processDueDeliveries(c: Ctx): Promise<void> {
  const { db, iso } = c;
  if (c.state.delivering) return c.state.delivering.then(() => processDueDeliveries(c));
  c.state.delivering = (async () => {
    const due = db
      .select()
      .from(deliveries)
      .where(and(eq(deliveries.status, "pending"), lte(deliveries.nextAttemptAt, iso())))
      .orderBy(asc(deliveries.nextAttemptAt))
      .limit(50)
      .all();
    if (due.length === 0) return;
    const targetRows = db
      .select()
      .from(webhooks)
      .where(inArray(webhooks.id, [...new Set(due.map((d) => d.webhookId))]))
      .all();
    const targets = new Map<string, Target>(targetRows.map((t) => [t.id, t]));
    let smtp: Promise<SmtpSettings> | null = null;
    const loadSmtp = () => {
      smtp ??= resolveSmtp(c);
      return smtp;
    };
    for (const listed of due) {
      const target = targets.get(listed.webhookId);
      if (!target?.enabled) continue;
      const { file, values } = await placeholderValues(c, listed.invoiceId);
      // Unmittelbar vor dem Versuch neu gelesen: inzwischen verworfen (etwa ein Konto abgewählt) oder schon von
      // „Jetzt senden“ erledigt, geht sie nicht raus
      const delivery = stillDue(c, listed.id);
      if (!delivery) continue;
      record(c, delivery, await attempt(c, target, file, values, loadSmtp));
    }
  })().finally(() => {
    c.state.delivering = null;
  });
  return c.state.delivering;
}
