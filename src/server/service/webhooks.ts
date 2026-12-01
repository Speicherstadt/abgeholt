/** Webhook-Ziele und Zustellungen mit Wiederholung. Teil von createService (../service.ts). */
import { and, asc, desc, eq, inArray, lte, sql } from "drizzle-orm";
import type { Db } from "../db/index.ts";
import { accounts, deliveries, invoices, webhooks } from "../db/schema.ts";
import { attemptDelivery } from "../webhook/deliver.ts";
import { type PlaceholderValues, unknownPlaceholders } from "../webhook/template.ts";
import { type Ctx, retryDelaysMs, ServiceError } from "./context.ts";
import { getInvoiceFile, getInvoiceRow } from "./invoices.ts";

type WebhookInput = {
  name: string;
  url: string;
  headers?: Record<string, string>;
  fileField?: string;
  params?: Record<string, string>;
  enabled?: boolean;
};

function validateWebhook(input: Partial<WebhookInput>) {
  const texts = [
    input.url ?? "",
    ...Object.values(input.headers ?? {}),
    ...Object.values(input.params ?? {}),
  ];
  const unknown = [...new Set(texts.flatMap(unknownPlaceholders))];
  if (unknown.length > 0) {
    throw new ServiceError(
      400,
      `Unbekannte Platzhalter: ${unknown.map((u) => `{{${u}}}`).join(", ")}`,
    );
  }
  if (input.url !== undefined) {
    let parsed: URL;
    try {
      parsed = new URL(input.url.replace(/\{\{[^}]*\}\}/g, "x"));
    } catch {
      throw new ServiceError(400, "URL ist ungültig");
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new ServiceError(400, "URL muss mit http:// oder https:// beginnen");
    }
  }
}

async function webhookView(c: Ctx, row: typeof webhooks.$inferSelect) {
  const { db, cipher } = c;
  const headers = await cipher.decrypt(row.headersCiphertext);
  const counts = db
    .select({ status: deliveries.status, n: sql<number>`count(*)` })
    .from(deliveries)
    .where(eq(deliveries.webhookId, row.id))
    .groupBy(deliveries.status)
    .all();
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    /** Header-Namen; die Werte (oft ein Token) gibt die API nie heraus. */
    headerNames: Object.keys(headers),
    fileField: row.fileField,
    params: JSON.parse(row.params) as Record<string, string>,
    enabled: row.enabled,
    createdAt: row.createdAt,
    deliveries: Object.fromEntries(counts.map((c) => [c.status, c.n])) as Record<string, number>,
  };
}

export async function listWebhooks(c: Ctx) {
  const { db } = c;
  return Promise.all(
    db
      .select()
      .from(webhooks)
      .orderBy(asc(webhooks.name))
      .all()
      .map((row) => webhookView(c, row)),
  );
}

export async function getWebhook(c: Ctx, id: string) {
  const { db } = c;
  const row = db.select().from(webhooks).where(eq(webhooks.id, id)).get();
  if (!row) throw new ServiceError(404, "Webhook nicht gefunden");
  return webhookView(c, row);
}

export async function createWebhook(c: Ctx, input: WebhookInput) {
  const { db, cipher } = c;
  validateWebhook(input);
  const id = crypto.randomUUID();
  db.insert(webhooks)
    .values({
      id,
      name: input.name,
      url: input.url,
      headersCiphertext: await cipher.encrypt(input.headers ?? {}),
      fileField: input.fileField || "file",
      params: JSON.stringify(input.params ?? {}),
      enabled: input.enabled ?? true,
    })
    .run();
  return getWebhook(c, id);
}

export async function updateWebhook(c: Ctx, id: string, input: Partial<WebhookInput>) {
  const { db, cipher } = c;
  const row = db.select().from(webhooks).where(eq(webhooks.id, id)).get();
  if (!row) throw new ServiceError(404, "Webhook nicht gefunden");
  validateWebhook(input);
  const patch: Partial<typeof webhooks.$inferInsert> = {};
  if (input.name !== undefined) patch.name = input.name;
  if (input.url !== undefined) patch.url = input.url;
  if (input.fileField !== undefined) patch.fileField = input.fileField || "file";
  if (input.params !== undefined) patch.params = JSON.stringify(input.params);
  if (input.enabled !== undefined) patch.enabled = input.enabled;
  if (input.headers !== undefined) {
    // Ein leerer Wert behält den gespeicherten (die UI kennt ihn nicht); fehlende Namen entfallen
    const current = await cipher.decrypt(row.headersCiphertext);
    const next: Record<string, string> = {};
    for (const [k, v] of Object.entries(input.headers)) {
      const value = v || current[k];
      if (value) next[k] = value;
    }
    patch.headersCiphertext = await cipher.encrypt(next);
  }
  if (Object.keys(patch).length > 0)
    db.update(webhooks).set(patch).where(eq(webhooks.id, id)).run();
  return getWebhook(c, id);
}

export function deleteWebhook(c: Ctx, id: string) {
  const { db } = c;
  const deleted = db
    .delete(webhooks)
    .where(eq(webhooks.id, id))
    .returning({ id: webhooks.id })
    .all();
  if (deleted.length === 0) throw new ServiceError(404, "Webhook nicht gefunden");
}

/** Neue Rechnung: eine Zustellung je eingeschaltetem Ziel. */
export function enqueueDeliveries(c: Ctx, tx: Pick<Db, "select" | "insert">, invoiceRowId: string) {
  const { iso } = c;
  const targets = tx
    .select({ id: webhooks.id })
    .from(webhooks)
    .where(eq(webhooks.enabled, true))
    .all();
  for (const target of targets) {
    tx.insert(deliveries)
      .values({
        id: crypto.randomUUID(),
        webhookId: target.id,
        invoiceId: invoiceRowId,
        nextAttemptAt: iso(),
      })
      .onConflictDoNothing()
      .run();
  }
}

/** Schickt schon vorhandene Rechnungen an ein Ziel (etwa nach dem Anlegen). */
export function sendExisting(c: Ctx, webhookId: string) {
  const { db, iso } = c;
  const target = db.select().from(webhooks).where(eq(webhooks.id, webhookId)).get();
  if (!target) throw new ServiceError(404, "Webhook nicht gefunden");
  const all = db.select({ id: invoices.id }).from(invoices).all();
  let queued = 0;
  for (const invoice of all) {
    const result = db
      .insert(deliveries)
      .values({ id: crypto.randomUUID(), webhookId, invoiceId: invoice.id, nextAttemptAt: iso() })
      .onConflictDoNothing()
      .returning({ id: deliveries.id })
      .all();
    queued += result.length;
  }
  void processDueDeliveries(c);
  return { queued };
}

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
  if (!row) throw new ServiceError(404, "Zustellung nicht gefunden");
  if (row.status === "sent") throw new ServiceError(409, "Schon zugestellt");
  db.update(deliveries)
    .set({ status: "pending", nextAttemptAt: iso() })
    .where(eq(deliveries.id, id))
    .run();
  await processDueDeliveries(c);
  return listDeliveries(c, {}).find((d) => d.id === id)!;
}

/** Arbeitet fällige Zustellungen ab; läuft höchstens einmal gleichzeitig. */
export function processDueDeliveries(c: Ctx): Promise<void> {
  const { db, recipes, cipher, options, now, iso } = c;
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
    const targets = new Map<string, typeof webhooks.$inferSelect>(targetRows.map((t) => [t.id, t]));
    for (const delivery of due) {
      const target = targets.get(delivery.webhookId);
      if (!target?.enabled) continue;
      const invoice = getInvoiceRow(c, delivery.invoiceId);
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
      const result = await attemptDelivery(
        {
          url: target.url,
          headers: await cipher.decrypt(target.headersCiphertext),
          fileField: target.fileField,
          params: JSON.parse(target.params) as Record<string, string>,
        },
        file,
        values,
        { fetch: options.fetch },
      );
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
        continue;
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
  })().finally(() => {
    c.state.delivering = null;
  });
  return c.state.delivering;
}
