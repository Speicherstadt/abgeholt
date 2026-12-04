/*
 * Werkzeuge für KI-Assistenten über MCP, wie in Haben (apps/web/src/server/modules/mcp/tools.ts): je Werkzeug Name,
 * Beschreibung, Eingabe als Zod-Form, das nötige Recht und eine dünne Hülle um den Dienst. Antworten statt Rohdaten:
 * Beträge in Euro (nicht in Cent), Datum als JJJJ-MM-TT, Links auf die Seite in Abgeholt.
 *
 * Kein Werkzeug gibt Sitzungen, Tokens, Passwörter oder Header von Webhook-Zielen aus.
 */
import { z } from "zod";
import { DEVELOP_TOOLS } from "./develop-tools.ts";
import { type Account, defineTool, findAccount, type McpTool } from "./tool.ts";

export type { McpTool, ToolContext } from "./tool.ts";

const euros = (cents: number | null) => (cents === null ? null : cents / 100);
const limitSchema = z
  .number()
  .int()
  .min(1)
  .max(200)
  .default(50)
  .describe("Höchstens so viele Einträge (Standard 50)");

function accountView(a: Account) {
  const run = a.lastRun;
  return {
    id: a.id,
    name: a.name,
    recipe: a.recipeId,
    sessionSavedAt: a.sessionSavedAt,
    loginWindowOpen: a.login?.status === "open",
    lastRun: run && {
      id: run.id,
      status: run.status,
      startedAt: run.startedAt,
      downloaded: run.downloaded,
      skipped: run.skipped,
      errors: run.errors.map((e) => `Schritt „${e.step}“: ${e.message}`),
      waitingForCode: run.prompt?.label ?? null,
    },
  };
}

/** Was der Nutzer selbst tun muss, damit ein Konto wieder abholt */
function nextStep(a: Account): string | null {
  const status = a.lastRun?.status;
  if (status === "waiting")
    return `Code eingeben: ${a.lastRun?.prompt?.label ?? "Code"} (Werkzeug „enter_code“)`;
  if (status === "login_required") return "In Abgeholt unter Konten auf „Anmelden“ klicken";
  if (status === "failed")
    return "Erneut abrufen; scheitert es wieder, ist das Rezept zu reparieren";
  return null;
}

export const MCP_TOOLS: McpTool[] = [
  defineTool({
    name: "overview",
    title: "Übersicht",
    description:
      "Stand auf einen Blick: Konten mit letztem Abruf und was Handeln braucht (Anmeldung, Code, Fehler), " +
      "Rechnungen gesamt und die neuesten, gescheiterte Zustellungen. Guter Einstieg vor jeder anderen Frage.",
    scope: "read",
    input: {},
    run: async (_args, { service, base }) => {
      const [accounts, invoices, overview] = await Promise.all([
        service.listAccounts(),
        Promise.resolve(service.listInvoices({ limit: 5 })),
        Promise.resolve(service.overview()),
      ]);
      return {
        accounts: accounts.map((a) => ({
          name: a.name,
          recipe: a.recipeId,
          lastRun: a.lastRun?.status ?? "noch nie",
          startedAt: a.lastRun?.startedAt ?? null,
          nextStep: nextStep(a),
        })),
        invoicesTotal: invoices.total,
        latestInvoices: invoices.data.map((i) => ({
          date: i.date,
          number: i.invoiceId,
          title: i.title,
          amount: euros(i.total),
          currency: i.currency,
        })),
        failedDeliveries: overview.failedDeliveries,
        fetchingAll: overview.fetchingAll,
        link: base,
      };
    },
  }),
  defineTool({
    name: "accounts",
    title: "Konten",
    description:
      "Alle Konten (je Portal eins) mit Rezept, Anmeldung und dem letzten Abruf: Status, neu und übersprungen, " +
      "Fehler mit dem Schritt des Rezepts, und ob der Abruf auf einen Code wartet.",
    scope: "read",
    input: {},
    run: async (_args, { service }) => (await service.listAccounts()).map(accountView),
  }),
  defineTool({
    name: "invoices",
    title: "Rechnungen",
    description:
      "Abgeholte Rechnungen, neueste zuerst, mit Datum, Konto, Nummer, Titel, Betrag in Euro bzw. Währung, Dateiart, " +
      "Stand der Weitergabe und einem Link auf die Datei. Filter nach Konto, Zeitraum und Suchtext.",
    scope: "read",
    input: {
      account: z.string().optional().describe("Name oder ID des Kontos, etwa „Amazon privat“"),
      from: z.string().date().optional().describe("Rechnungsdatum ab (JJJJ-MM-TT)"),
      to: z.string().date().optional().describe("Rechnungsdatum bis (JJJJ-MM-TT)"),
      search: z.string().optional().describe("Teil von Nummer oder Titel"),
      limit: limitSchema,
    },
    run: async ({ account, from, to, search, limit }, { service, base }) => {
      const accountId = account ? (await findAccount(service, account)).id : undefined;
      const accountNames = new Map((await service.listAccounts()).map((a) => [a.id, a.name]));
      const q = search?.toLowerCase();
      const matches = service
        .listInvoices({ accountId, limit: 500 })
        .data.filter(
          (i) =>
            (!from || i.date >= from) &&
            (!to || i.date <= to) &&
            (!q || `${i.invoiceId} ${i.title ?? ""}`.toLowerCase().includes(q)),
        );
      return {
        count: matches.length,
        totalEuro: euros(
          matches
            .filter((i) => (i.currency ?? "EUR") === "EUR")
            .reduce((s, i) => s + (i.total ?? 0), 0),
        ),
        invoices: matches.slice(0, limit).map((i) => ({
          id: i.id,
          date: i.date,
          account: (i.accountId && accountNames.get(i.accountId)) ?? null,
          recipe: i.recipeId,
          number: i.invoiceId,
          title: i.title,
          amount: euros(i.total),
          currency: i.currency,
          kind: i.kind,
          deliveries: i.deliveries.map((d) => d.status),
          link: `${base}/api/v1/invoices/${i.id}/file`,
        })),
      };
    },
  }),
  defineTool({
    name: "deliveries",
    title: "Zustellungen",
    description:
      "Weitergabe der Rechnungen an die Ziele (etwa Haben): gescheiterte und wartende zuerst, mit Versuchen und letzter Antwort.",
    scope: "read",
    input: {
      status: z
        .enum(["pending", "sent", "failed"])
        .optional()
        .describe("Nur wartend, zugestellt oder gescheitert"),
      limit: limitSchema,
    },
    run: async ({ status, limit }, { service }) => {
      const targetNames = new Map((await service.listWebhooks()).map((w) => [w.id, w.name]));
      const rank = { failed: 0, pending: 1, sent: 2 } as const;
      return service
        .listDeliveries({ status, limit: 200 })
        .sort((a, b) => rank[a.status] - rank[b.status] || b.createdAt.localeCompare(a.createdAt))
        .slice(0, limit)
        .map((d) => ({
          id: d.id,
          invoice: d.externalInvoiceId,
          account: d.accountName,
          date: d.date,
          destination: targetNames.get(d.webhookId) ?? null,
          status: d.status,
          attempts: d.attempts,
          lastError: d.lastError,
          nextAttemptAt: d.status === "pending" ? d.nextAttemptAt : null,
        }));
    },
  }),
  defineTool({
    name: "fetch",
    title: "Rechnungen abrufen",
    description:
      "Holt neue Rechnungen: ohne Konto alle Konten nacheinander, sonst nur das genannte. Läuft im Hintergrund; " +
      "den Stand zeigt danach „accounts“. Braucht ein Konto eine Anmeldung oder einen Code, sagt das Ergebnis dort, was zu tun ist.",
    scope: "fetch",
    writes: true,
    input: {
      account: z.string().optional().describe("Name oder ID des Kontos; leer: alle"),
      since: z
        .string()
        .date()
        .optional()
        .describe("Rechnungen ab diesem Datum (JJJJ-MM-TT); Standard wie in der App"),
    },
    run: async ({ account, since }, { service }) => {
      if (!account) {
        const { queued } = service.startAllRuns();
        return {
          started: queued,
          hint: "Alle Konten werden nacheinander abgerufen; Stand mit „accounts“ prüfen.",
        };
      }
      const a = await findAccount(service, account);
      const run = await service.startRun(a.id, since ? { since } : {});
      return {
        account: a.name,
        run: run.id,
        status: run.status,
        hint: "Stand mit „accounts“ prüfen.",
      };
    },
  }),
  defineTool({
    name: "enter_code",
    title: "Code eingeben",
    description:
      "Beantwortet die Frage eines laufenden Abrufs nach einem Code (etwa aus einer E-Mail oder SMS). " +
      "Nur mit einem Code, den der Nutzer gerade genannt hat; nie raten.",
    scope: "fetch",
    writes: true,
    input: {
      account: z.string().describe("Name oder ID des Kontos, dessen Abruf wartet"),
      code: z.string().min(1).describe("Der Code"),
    },
    run: async ({ account, code }, { service }) => {
      const a = await findAccount(service, account);
      const run = a.lastRun;
      if (run?.status !== "waiting" || !run.prompt)
        throw new Error(`Der Abruf von „${a.name}“ wartet auf keinen Code`);
      const after = service.answerPrompt(run.id, { promptId: run.prompt.id, code: code.trim() });
      return { account: a.name, status: after.status };
    },
  }),
  defineTool({
    name: "resend",
    title: "Zustellung erneut senden",
    description:
      "Sendet eine gescheiterte oder wartende Zustellung sofort erneut (ID aus „deliveries“).",
    scope: "fetch",
    writes: true,
    input: { delivery: z.string().describe("ID der Zustellung") },
    run: async ({ delivery }, { service }) => {
      const d = await service.retryDelivery(delivery);
      return { status: d.status, attempts: d.attempts, lastError: d.lastError };
    },
  }),
  ...DEVELOP_TOOLS,
];
