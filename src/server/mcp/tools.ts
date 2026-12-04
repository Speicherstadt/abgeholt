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
    rezept: a.recipeId,
    sitzungVom: a.sessionSavedAt,
    anmeldefensterOffen: a.login?.status === "open",
    letzterAbruf: run && {
      id: run.id,
      status: run.status,
      gestartet: run.startedAt,
      neu: run.downloaded,
      uebersprungen: run.skipped,
      fehler: run.errors.map((e) => `Schritt „${e.step}“: ${e.message}`),
      wartetAufCode: run.prompt?.label ?? null,
    },
  };
}

/** Was der Nutzer selbst tun muss, damit ein Konto wieder abholt */
function nextStep(a: Account): string | null {
  const status = a.lastRun?.status;
  if (status === "waiting")
    return `Code eingeben: ${a.lastRun?.prompt?.label ?? "Code"} (Werkzeug „code_eingeben“)`;
  if (status === "login_required") return "In Abgeholt unter Konten auf „Anmelden“ klicken";
  if (status === "failed")
    return "Erneut abrufen; scheitert es wieder, ist das Rezept zu reparieren";
  return null;
}

export const MCP_TOOLS: McpTool[] = [
  defineTool({
    name: "uebersicht",
    title: "Übersicht",
    description:
      "Stand auf einen Blick: Konten mit letztem Abruf und was Handeln braucht (Anmeldung, Code, Fehler), " +
      "Rechnungen gesamt und die neuesten, gescheiterte Zustellungen. Guter Einstieg vor jeder anderen Frage.",
    scope: "lesen",
    input: {},
    run: async (_args, { service, base }) => {
      const [accounts, invoices, overview] = await Promise.all([
        service.listAccounts(),
        Promise.resolve(service.listInvoices({ limit: 5 })),
        Promise.resolve(service.overview()),
      ]);
      return {
        konten: accounts.map((a) => ({
          name: a.name,
          rezept: a.recipeId,
          letzterAbruf: a.lastRun?.status ?? "noch nie",
          am: a.lastRun?.startedAt ?? null,
          zuTun: nextStep(a),
        })),
        rechnungenGesamt: invoices.total,
        neuesteRechnungen: invoices.data.map((i) => ({
          datum: i.date,
          nummer: i.invoiceId,
          titel: i.title,
          betrag: euros(i.total),
          waehrung: i.currency,
        })),
        gescheiterteZustellungen: overview.failedDeliveries,
        alleAbrufenLaeuft: overview.fetchingAll,
        link: base,
      };
    },
  }),
  defineTool({
    name: "konten",
    title: "Konten",
    description:
      "Alle Konten (je Portal eins) mit Rezept, Anmeldung und dem letzten Abruf: Status, neu und übersprungen, " +
      "Fehler mit dem Schritt des Rezepts, und ob der Abruf auf einen Code wartet.",
    scope: "lesen",
    input: {},
    run: async (_args, { service }) => (await service.listAccounts()).map(accountView),
  }),
  defineTool({
    name: "rechnungen",
    title: "Rechnungen",
    description:
      "Abgeholte Rechnungen, neueste zuerst, mit Datum, Konto, Nummer, Titel, Betrag in Euro bzw. Währung, Dateiart, " +
      "Stand der Weitergabe und einem Link auf die Datei. Filter nach Konto, Zeitraum und Suchtext.",
    scope: "lesen",
    input: {
      konto: z.string().optional().describe("Name oder ID des Kontos, etwa „Amazon privat“"),
      von: z.string().date().optional().describe("Rechnungsdatum ab (JJJJ-MM-TT)"),
      bis: z.string().date().optional().describe("Rechnungsdatum bis (JJJJ-MM-TT)"),
      suche: z.string().optional().describe("Teil von Nummer oder Titel"),
      limit: limitSchema,
    },
    run: async ({ konto, von, bis, suche, limit }, { service, base }) => {
      const accountId = konto ? (await findAccount(service, konto)).id : undefined;
      const accountNames = new Map((await service.listAccounts()).map((a) => [a.id, a.name]));
      const q = suche?.toLowerCase();
      const matches = service
        .listInvoices({ accountId, limit: 500 })
        .data.filter(
          (i) =>
            (!von || i.date >= von) &&
            (!bis || i.date <= bis) &&
            (!q || `${i.invoiceId} ${i.title ?? ""}`.toLowerCase().includes(q)),
        );
      return {
        anzahl: matches.length,
        summeEuro: euros(
          matches
            .filter((i) => (i.currency ?? "EUR") === "EUR")
            .reduce((s, i) => s + (i.total ?? 0), 0),
        ),
        rechnungen: matches.slice(0, limit).map((i) => ({
          id: i.id,
          datum: i.date,
          konto: (i.accountId && accountNames.get(i.accountId)) ?? null,
          rezept: i.recipeId,
          nummer: i.invoiceId,
          titel: i.title,
          betrag: euros(i.total),
          waehrung: i.currency,
          datei: i.kind,
          weitergabe: i.deliveries.map((d) => d.status),
          link: `${base}/api/v1/invoices/${i.id}/file`,
        })),
      };
    },
  }),
  defineTool({
    name: "zustellungen",
    title: "Zustellungen",
    description:
      "Weitergabe der Rechnungen an die Ziele (etwa Haben): gescheiterte und wartende zuerst, mit Versuchen und letzter Antwort.",
    scope: "lesen",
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
          rechnung: d.externalInvoiceId,
          konto: d.accountName,
          datum: d.date,
          ziel: targetNames.get(d.webhookId) ?? null,
          status: d.status,
          versuche: d.attempts,
          letzterFehler: d.lastError,
          naechsterVersuch: d.status === "pending" ? d.nextAttemptAt : null,
        }));
    },
  }),
  defineTool({
    name: "abrufen",
    title: "Rechnungen abrufen",
    description:
      "Holt neue Rechnungen: ohne Konto alle Konten nacheinander, sonst nur das genannte. Läuft im Hintergrund; " +
      "den Stand zeigt danach „konten“. Braucht ein Konto eine Anmeldung oder einen Code, sagt das Ergebnis dort, was zu tun ist.",
    scope: "abrufen",
    writes: true,
    input: {
      konto: z.string().optional().describe("Name oder ID des Kontos; leer: alle"),
      seit: z
        .string()
        .date()
        .optional()
        .describe("Rechnungen ab diesem Datum (JJJJ-MM-TT); Standard wie in der App"),
    },
    run: async ({ konto, seit }, { service }) => {
      if (!konto) {
        const { queued } = service.startAllRuns();
        return {
          gestartet: queued,
          hinweis: "Alle Konten werden nacheinander abgerufen; Stand mit „konten“ prüfen.",
        };
      }
      const a = await findAccount(service, konto);
      const run = await service.startRun(a.id, seit ? { since: seit } : {});
      return {
        konto: a.name,
        abruf: run.id,
        status: run.status,
        hinweis: "Stand mit „konten“ prüfen.",
      };
    },
  }),
  defineTool({
    name: "code_eingeben",
    title: "Code eingeben",
    description:
      "Beantwortet die Frage eines laufenden Abrufs nach einem Code (etwa aus einer E-Mail oder SMS). " +
      "Nur mit einem Code, den der Nutzer gerade genannt hat; nie raten.",
    scope: "abrufen",
    writes: true,
    input: {
      konto: z.string().describe("Name oder ID des Kontos, dessen Abruf wartet"),
      code: z.string().min(1).describe("Der Code"),
    },
    run: async ({ konto, code }, { service }) => {
      const a = await findAccount(service, konto);
      const run = a.lastRun;
      if (run?.status !== "waiting" || !run.prompt)
        throw new Error(`Der Abruf von „${a.name}“ wartet auf keinen Code`);
      const after = service.answerPrompt(run.id, { promptId: run.prompt.id, code: code.trim() });
      return { konto: a.name, status: after.status };
    },
  }),
  defineTool({
    name: "erneut_senden",
    title: "Zustellung erneut senden",
    description:
      "Sendet eine gescheiterte oder wartende Zustellung sofort erneut (ID aus „zustellungen“).",
    scope: "abrufen",
    writes: true,
    input: { zustellung: z.string().describe("ID der Zustellung") },
    run: async ({ zustellung }, { service }) => {
      const d = await service.retryDelivery(zustellung);
      return { status: d.status, versuche: d.attempts, letzterFehler: d.lastError };
    },
  }),
  ...DEVELOP_TOOLS,
];
