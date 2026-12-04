/**
 * Die REST-API der Demo, ganz im Browser (Build mit VITE_DEMO=1, wie in Soll): beantwortet dieselben Aufrufe wie
 * der Server aus einem Zustand im Speicher. Abrufe, Anmeldung und Zustellung laufen nur zum Schein, mit kurzen
 * Pausen; GitHub fragt beim ersten Abruf einen Code ab, damit man den Dialog sieht. Neuladen setzt alles zurück.
 */
import type { Account, Delivery, Run } from "../api.ts";
import { anfang, recipes, vor, type Zustand } from "./daten.ts";
import { beispielPdf } from "./pdf.ts";

let z: Zustand = anfang();
let codeGefragt = false;
let alleLaufen = false;

const jetzt = () => new Date().toISOString();
const warten = (ms: number) => new Promise((r) => setTimeout(r, ms));

class DemoFehler extends Error {}

const placeholders: Record<string, string> = {
  recipe: "Rezept-ID",
  recipe_name: "Name des Rezepts",
  account: "Name des Kontos",
  invoice_id: "Rechnungs-ID im Portal",
  date: "Rechnungsdatum",
  title: "Titel der Rechnung",
  filename: "Dateiname",
};

// i18n-ignore: Hostnamen der Anbieter
const presets = {
  gmail: { host: "imap.gmail.com", port: 993 },
  gmx: { host: "imap.gmx.net", port: 993 },
  webde: { host: "imap.web.de", port: 993 },
  posteo: { host: "posteo.de", port: 993 },
  mailboxorg: { host: "imap.mailbox.org", port: 993 },
};

const run = (id: string | null) => z.runs.find((r) => r.id === id) ?? null;

function account(id: string): Account {
  const a = z.accounts.find((x) => x.id === id);
  if (!a) throw new DemoFehler("Konto nicht gefunden");
  const { lastRunId, ...rest } = a;
  return { ...rest, lastRun: run(lastRunId) };
}

const invoice = (i: Zustand["invoices"][number]) => ({
  ...i,
  deliveries: z.deliveries
    .filter((d) => d.invoiceId === i.id)
    .map(({ id, webhookId, status, attempts, responseStatus, lastError }) => ({
      id,
      webhookId,
      status,
      attempts,
      responseStatus,
      lastError,
    })),
});

function delivery(d: Zustand["deliveries"][number]): Delivery {
  const i = z.invoices.find((x) => x.id === d.invoiceId);
  return {
    ...d,
    recipeId: i?.recipeId ?? "",
    externalInvoiceId: i?.invoiceId ?? "",
    date: i?.date ?? "",
    accountName: z.accounts.find((a) => a.id === i?.accountId)?.name ?? null,
  };
}

const webhook = (w: Zustand["webhooks"][number]) => {
  const zaehlen: Record<string, number> = {};
  for (const d of z.deliveries.filter((x) => x.webhookId === w.id))
    zaehlen[d.status] = (zaehlen[d.status] ?? 0) + 1;
  return { ...w, deliveries: zaehlen };
};

/** Ein Abruf zum Schein: läuft kurz, fragt bei GitHub einmal einen Code ab, findet nichts Neues */
async function abrufen(accountId: string): Promise<Run> {
  const a = z.accounts.find((x) => x.id === accountId);
  if (!a) throw new DemoFehler("Konto nicht gefunden");
  if (run(a.lastRunId)?.status === "running")
    throw new DemoFehler("Für dieses Konto läuft schon ein Abruf");
  const bekannt = z.invoices.filter((i) => i.accountId === accountId).length;
  const r: Run = {
    id: `lauf-${crypto.randomUUID()}`,
    accountId,
    recipeId: a.recipeId,
    recipeVersion: recipes.find((x) => x.id === a.recipeId)?.version ?? "1.0.0",
    status: "running",
    since: vor(31).slice(0, 10),
    found: 0,
    downloaded: 0,
    skipped: 0,
    errors: [],
    log: ["Sitzung geladen"],
    startedAt: jetzt(),
    finishedAt: null,
    prompt: null,
  };
  z.runs.push(r);
  a.lastRunId = r.id;
  void (async () => {
    await warten(1500);
    if (a.recipeId === "github" && !codeGefragt) {
      codeGefragt = true;
      Object.assign(r, {
        status: "waiting",
        prompt: {
          id: `frage-${r.id}`,
          kind: "code",
          label: "Bestätigungscode aus der E-Mail von GitHub",
        },
      });
      r.log.push("GitHub fragt nach einem Bestätigungscode");
      return;
    }
    fertig(
      r,
      a.recipeId === "smartmobil-de" && (a.sessionSavedAt ?? "") < vor(1) ? "login_required" : "ok",
      bekannt,
    );
  })();
  return r;
}

function fertig(r: Run, status: Run["status"], bekannt: number) {
  Object.assign(r, {
    status,
    found: bekannt,
    skipped: status === "ok" ? bekannt : 0,
    finishedAt: jetzt(),
    prompt: null,
  });
  r.log.push(status === "ok" ? "Rechnungen gelesen, nichts Neues" : "Anmeldung nötig");
}

async function anmelden(accountId: string) {
  const a = z.accounts.find((x) => x.id === accountId);
  if (!a) throw new DemoFehler("Konto nicht gefunden");
  a.login = { status: "open", message: null };
  void warten(3000).then(() => {
    a.login = { status: "ok", message: null };
    a.sessionSavedAt = jetzt();
  });
  return account(accountId);
}

function antworten(runId: string, body: { promptId: string; code: string }) {
  const r = run(runId);
  if (!r?.prompt || r.prompt.id !== body.promptId) throw new DemoFehler("Keine offene Frage");
  if (!/^\d{4,8}$/.test(body.code))
    throw new DemoFehler("In der Demo passt jeder Code aus 4 bis 8 Ziffern");
  Object.assign(r, { status: "running", prompt: null });
  r.log.push("Code eingegeben");
  const bekannt = z.invoices.filter((i) => i.accountId === r.accountId).length;
  void warten(1200).then(() => fertig(r, "ok", bekannt));
  return r;
}

function alleAbrufen() {
  if (alleLaufen) throw new DemoFehler("„Alle abrufen“ läuft schon");
  const ids = z.accounts.map((a) => a.id);
  alleLaufen = true;
  void (async () => {
    for (const id of ids) {
      await abrufen(id).catch(() => null);
      await warten(1800);
    }
    alleLaufen = false;
  })();
  return { queued: ids.length };
}

function ueberblick() {
  return {
    accountsNeedingAttention: z.accounts.filter((a) =>
      ["failed", "login_required", "waiting"].includes(run(a.lastRunId)?.status ?? ""),
    ).length,
    failedDeliveries: z.deliveries.filter((d) => d.status === "failed").length,
    fetchingAll: alleLaufen,
  };
}

function zustellen(d: Zustand["deliveries"][number]) {
  void warten(1200).then(() =>
    Object.assign(d, {
      status: "sent",
      attempts: d.attempts + 1,
      responseStatus: 201,
      lastError: null,
      deliveredAt: jetzt(),
    }),
  );
}

function vorhandeneSenden(webhookId: string) {
  let queued = 0;
  for (const i of z.invoices) {
    if (z.deliveries.some((d) => d.webhookId === webhookId && d.invoiceId === i.id)) continue;
    const d = {
      id: `zustellung-${crypto.randomUUID()}`,
      webhookId,
      invoiceId: i.id,
      status: "pending" as const,
      attempts: 0,
      nextAttemptAt: jetzt(),
      responseStatus: null,
      lastError: null,
      createdAt: jetzt(),
      deliveredAt: null,
    };
    z.deliveries.push(d);
    zustellen(d);
    queued++;
  }
  return { queued };
}

type Body = Record<string, unknown>;
type Route = [string, RegExp, (m: RegExpMatchArray, body: Body) => unknown];

const routen: Route[] = [
  ["GET", /^\/recipes$/, () => ({ data: recipes, errors: [] })],
  ["GET", /^\/accounts$/, () => ({ data: z.accounts.map((a) => account(a.id)) })],
  ["POST", /^\/accounts$/, (_, b) => kontoAnlegen(b)],
  ["PATCH", /^\/accounts\/([^/]+)$/, (m, b) => kontoAendern(m[1] ?? "", b)],
  ["DELETE", /^\/accounts\/([^/]+)$/, (m) => kontoLoeschen(m[1] ?? "")],
  ["POST", /^\/accounts\/([^/]+)\/login$/, (m) => anmelden(m[1] ?? "")],
  ["POST", /^\/accounts\/([^/]+)\/runs$/, (m) => abrufen(m[1] ?? "")],
  ["POST", /^\/runs\/all$/, () => alleAbrufen()],
  ["GET", /^\/overview$/, () => ueberblick()],
  [
    "POST",
    /^\/runs\/([^/]+)\/answer$/,
    (m, b) => antworten(m[1] ?? "", b as { promptId: string; code: string }),
  ],
  [
    "GET",
    /^\/runs\?accountId=([^&]+)/,
    (m) => ({
      data: z.runs.filter((r) => r.accountId === decodeURIComponent(m[1] ?? "")).reverse(),
    }),
  ],
  [
    "GET",
    /^\/invoices/,
    () => ({
      data: [...z.invoices].sort((a, b) => b.date.localeCompare(a.date)).map(invoice),
      total: z.invoices.length,
    }),
  ],
  ["GET", /^\/webhooks$/, () => ({ data: z.webhooks.map(webhook), placeholders })],
  ["POST", /^\/webhooks$/, (_, b) => zielSpeichern(null, b)],
  ["PATCH", /^\/webhooks\/([^/]+)$/, (m, b) => zielSpeichern(m[1] ?? "", b)],
  ["DELETE", /^\/webhooks\/([^/]+)$/, (m) => zielLoeschen(m[1] ?? "")],
  ["POST", /^\/webhooks\/([^/]+)\/send-existing$/, (m) => vorhandeneSenden(m[1] ?? "")],
  ["GET", /^\/deliveries/, () => ({ data: [...z.deliveries].reverse().map(delivery) })],
  ["POST", /^\/deliveries\/([^/]+)\/retry$/, (m) => nochmal(m[1] ?? "")],
  ["GET", /^\/settings\/mail$/, () => ({ data: z.mail, presets })],
  [
    "PUT",
    /^\/settings\/mail$/,
    (_, b) =>
      (z.mail = {
        host: String(b.host),
        port: Number(b.port),
        user: String(b.user),
        folder: String(b.folder || "INBOX"),
        hasPassword: true,
      }),
  ],
  ["DELETE", /^\/settings\/mail$/, () => postfachEntfernen()],
  ["POST", /^\/settings\/mail\/test$/, () => ({ messages: 42 })],
  ["GET", /^\/settings\/window$/, () => ({ oeffnen: "app", browser: null, lokal: true })],
  [
    "PUT",
    /^\/settings\/window$/,
    () => {
      throw new DemoFehler("In der Demo öffnet sich die Oberfläche im Browser");
    },
  ],
  ["GET", /^\/settings\/schedule$/, () => ({ aktiv: false, uhrzeit: "07:00", zuletzt: null })],
  [
    "PUT",
    /^\/settings\/schedule$/,
    () => {
      throw new DemoFehler("In der Demo läuft nichts automatisch");
    },
  ],
  ["GET", /^\/settings\/access$/, () => ({ enabled: false, tokens: [], calls: [] })],
  [
    "PUT",
    /^\/settings\/access$/,
    () => {
      throw new DemoFehler("In der Demo gibt es keinen Zugang für KI-Assistenten");
    },
  ],
  [
    "POST",
    /^\/settings\/access\/tokens$/,
    () => {
      throw new DemoFehler("In der Demo gibt es keine API-Tokens");
    },
  ],
];

function kontoAnlegen(b: Body) {
  const id = `konto-${crypto.randomUUID()}`;
  const secrets = (b.secrets ?? {}) as Record<string, string>;
  z.accounts.push({
    id,
    recipeId: String(b.recipeId),
    name: String(b.name),
    secretNames: Object.keys(secrets).filter((k) => secrets[k]),
    sessionSavedAt: null,
    login: null,
    createdAt: jetzt(),
    lastRunId: null,
  });
  return account(id);
}

function kontoLoeschen(id: string) {
  z.accounts = z.accounts.filter((a) => a.id !== id);
}

function postfachEntfernen() {
  z.mail = null;
}

function kontoAendern(id: string, b: Body) {
  const a = z.accounts.find((x) => x.id === id);
  if (!a) throw new DemoFehler("Konto nicht gefunden");
  if (typeof b.name === "string") a.name = b.name;
  return account(id);
}

function zielSpeichern(id: string | null, b: Body) {
  if (!/^https?:\/\//.test(String(b.url)))
    throw new DemoFehler("Die URL muss mit http:// oder https:// beginnen");
  const daten = {
    name: String(b.name),
    url: String(b.url),
    headerNames: Object.keys((b.headers ?? {}) as object),
    fileField: String(b.fileField),
    params: (b.params ?? {}) as Record<string, string>,
    enabled: b.enabled !== false,
  };
  const vorhanden = z.webhooks.find((w) => w.id === id);
  if (vorhanden) Object.assign(vorhanden, daten);
  else z.webhooks.push({ id: `ziel-${crypto.randomUUID()}`, createdAt: jetzt(), ...daten });
  return webhook(vorhanden ?? (z.webhooks.at(-1) as Zustand["webhooks"][number]));
}

function zielLoeschen(id: string) {
  z.webhooks = z.webhooks.filter((w) => w.id !== id);
  z.deliveries = z.deliveries.filter((d) => d.webhookId !== id);
}

function nochmal(id: string) {
  const d = z.deliveries.find((x) => x.id === id);
  if (!d) throw new DemoFehler("Zustellung nicht gefunden");
  zustellen(d);
  return delivery(d);
}

/** Antwort auf einen Aufruf von /api/v1…, wie vom Server; ein Fehler mit der Meldung, die der Server gäbe */
export async function demoAntwort<T>(method: string, path: string, body?: unknown): Promise<T> {
  await warten(120);
  for (const [m, muster, fn] of routen) {
    const treffer = method === m ? path.match(muster) : null;
    if (treffer) return (await fn(treffer, (body ?? {}) as Body)) as T;
  }
  throw new DemoFehler(`In der Demo nicht verfügbar: ${method} ${path}`);
}

const dateien = new Map<string, string>();

/** Adresse der Beispielrechnung als PDF im Browser */
export function demoDatei(invoiceId: string) {
  const vorhanden = dateien.get(invoiceId);
  if (vorhanden) return vorhanden;
  const i = z.invoices.find((x) => x.id === invoiceId);
  if (!i) return "about:blank";
  const url = URL.createObjectURL(
    beispielPdf(i, z.accounts.find((a) => a.id === i.accountId)?.name ?? ""),
  );
  dateien.set(invoiceId, url);
  return url;
}

/** Für Tests: zurück auf den Anfang */
export function demoZuruecksetzen() {
  z = anfang();
  codeGefragt = false;
  alleLaufen = false;
}
