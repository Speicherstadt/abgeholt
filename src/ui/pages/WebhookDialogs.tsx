/** Dialoge der Weitergabe: „Haben anbinden“ und „Belegt anbinden“ mit zwei Feldern und das allgemeine Ziel für jeden Datei-Webhook. */
import { createSignal, For, Show } from "solid-js";
import { api, type Webhook } from "../api.ts";
import { Button } from "../components/button.tsx";
import { Dialog } from "../components/dialog.tsx";
import { Input } from "../components/input.tsx";
import { Textarea } from "../components/textarea.tsx";
import { m } from "../paraglide/messages.js";
import { ConfirmDialog, createAction, ErrorMessage } from "./Shared.tsx";

/** Beschreibung je Platzhalter in der Sprache der Oberfläche; unbekannte zeigen den Text vom Server */
const PLACEHOLDER_TEXT: Record<string, () => string> = {
  recipe: m.platzhalter_recipe,
  recipe_name: m.platzhalter_recipe_name,
  account: m.platzhalter_account,
  invoice_id: m.platzhalter_invoice_id,
  date: m.platzhalter_date,
  title: m.platzhalter_title,
  filename: m.platzhalter_filename,
};

/** „Name: Wert“ bzw. „name=wert“ je Zeile in ein Objekt */
const parseLines = (text: string, separator: ":" | "=") =>
  Object.fromEntries(
    text
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const i = line.indexOf(separator);
        return i < 0 ? [line, ""] : [line.slice(0, i).trim(), line.slice(i + 1).trim()];
      }),
  ) as Record<string, string>;

/** Ein Wert, der noch wie ein Platzhalter der Vorlage aussieht („<haben>“), ist nicht ausgefüllt */
const isUnfilled = (text: string) => /<[^>]*>/.test(text);

export type Template = "haben" | "belegt";

/**
 * Fertige Ziele aus der Speicherstadt, je mit Adresse und Token:
 * - Haben (Buchhaltung) nimmt Belege per POST /api/v1/belege an, mit einem Token, das `belege:anlegen` darf.
 *   Abgeholt kennzeichnet jede Rechnung, damit Haben doppelte erkennt.
 * - Belegt (Dokumentenarchiv) nimmt Originale per POST /api/dokumente an (Feld `datei`), mit einem Token mit dem Recht
 *   `schreiben`; dieselbe Datei beantwortet es mit 409, das gilt hier als zugestellt.
 */
const TEMPLATES = {
  haben: {
    name: "Haben",
    // i18n-ignore: Beispieladresse
    example: "https://haben.example.de",
    path: "/api/v1/belege",
    params: {
      externalSource: "abgeholt",
      externalId: "{{recipe}}:{{invoice_id}}",
      dateiname: "{{recipe}} {{date}} {{invoice_id}}",
    },
    title: m.haben_anbinden,
    intro: m.haben_intro,
    address: m.haben_adresse,
    addressHint: m.haben_adresse_hinweis,
    tokenHint: m.haben_token_hinweis,
  },
  belegt: {
    name: "Belegt",
    // i18n-ignore: Beispieladresse
    example: "https://belegt.example.de",
    path: "/api/dokumente",
    params: {},
    title: m.belegt_anbinden,
    intro: m.belegt_intro,
    address: m.belegt_adresse,
    addressHint: m.belegt_adresse_hinweis,
    tokenHint: m.belegt_token_hinweis,
  },
} satisfies Record<Template, unknown>;

export const TemplateDialog = (props: { template: Template; onDone: () => void }) => {
  const v = () => TEMPLATES[props.template];
  const save = createAction();
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    const address = String(form.get("adresse")).trim().replace(/\/+$/, "");
    const token = String(form.get("token")).trim();
    const ok = await save.run(async () => {
      if (isUnfilled(address) || isUnfilled(token)) throw new Error(m.haben_platzhalter_fehler());
      await api.createWebhook({
        name: v().name,
        url: `${address}${v().path}`,
        fileField: "datei",
        headers: { Authorization: `Bearer ${token}` },
        params: v().params,
        enabled: true,
      });
    });
    if (ok) props.onDone();
  };
  return (
    <Dialog
      open
      title={v().title()}
      onClose={props.onDone}
      actions={
        <>
          <Button variant="outline" onClick={props.onDone}>
            {m.abbrechen()}
          </Button>
          <Button type="submit" form="vorlage-formular" disabled={save.running()}>
            {m.anbinden()}
          </Button>
        </>
      }
    >
      <form id="vorlage-formular" class="flex flex-col gap-4" onSubmit={submit}>
        <p class="text-muted-foreground">{v().intro()}</p>
        <ErrorMessage text={save.error()} />
        <Input
          label={v().address()}
          name="adresse"
          type="url"
          required
          placeholder={v().example}
          spellcheck={false}
          autocapitalize="off"
          hint={v().addressHint()}
        />
        <Input
          label={m.haben_token()}
          name="token"
          type="password"
          required
          autocomplete="off"
          spellcheck={false}
          autocapitalize="off"
          hint={v().tokenHint()}
        />
      </form>
    </Dialog>
  );
};

export type Draft = {
  name: string;
  url: string;
  headers: string;
  fileField: string;
  params: string;
};

export const emptyDraft = (): Draft => ({
  name: "",
  url: "",
  headers: "",
  fileField: "file",
  params: "",
});

/** Ein vorhandenes Ziel als Entwurf; Header-Werte gibt die API nicht heraus, leer heißt unverändert */
export const draftFrom = (webhook: Webhook): Draft => ({
  name: webhook.name,
  url: webhook.url,
  headers: webhook.headerNames.map((n) => `${n}: `).join("\n"),
  fileField: webhook.fileField,
  params: Object.entries(webhook.params)
    .map(([k, v]) => `${k}=${v}`)
    .join("\n"),
});

const PlaceholderList = (props: { placeholders: Record<string, string> }) => (
  <details class="rounded-lg border border-border px-4 py-3">
    <summary class="cursor-pointer font-medium">{m.platzhalter()}</summary>
    <dl class="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-muted-foreground">
      <For each={Object.entries(props.placeholders)}>
        {(entry) => (
          <>
            <dt class="font-mono text-meta text-foreground" translate="no">{`{{${entry[0]}}}`}</dt>
            <dd>{PLACEHOLDER_TEXT[entry[0]]?.() ?? entry[1]}</dd>
          </>
        )}
      </For>
    </dl>
  </details>
);

export const WebhookForm = (props: {
  webhook: Webhook | null;
  draft: Draft;
  placeholders: Record<string, string>;
  onDone: () => void;
}) => {
  const save = createAction();
  const [confirmDelete, setConfirmDelete] = createSignal(false);

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    const body = {
      name: String(form.get("name")).trim(),
      url: String(form.get("url")).trim(),
      fileField: String(form.get("fileField")).trim(),
      headers: parseLines(String(form.get("headers") ?? ""), ":"),
      params: parseLines(String(form.get("params") ?? ""), "="),
      enabled: form.get("enabled") === "on",
    };
    const ok = await save.run(() =>
      props.webhook ? api.updateWebhook(props.webhook.id, body) : api.createWebhook(body),
    );
    if (ok) props.onDone();
  };

  return (
    <Dialog
      open
      title={props.webhook ? m.ziel_bearbeiten() : m.ziel_anlegen()}
      onClose={props.onDone}
      actions={
        <>
          <Show when={props.webhook}>
            <Button
              variant="ghost"
              class="me-auto text-danger"
              onClick={() => setConfirmDelete(true)}
            >
              {m.loeschen()}
            </Button>
          </Show>
          <Button variant="outline" onClick={props.onDone}>
            {m.abbrechen()}
          </Button>
          <Button type="submit" form="webhook-formular" disabled={save.running()}>
            {m.speichern()}
          </Button>
        </>
      }
    >
      <form id="webhook-formular" class="flex flex-col gap-4" onSubmit={submit}>
        <Show when={!props.webhook}>
          <p class="text-muted-foreground">{m.ziel_intro()}</p>
        </Show>
        <ErrorMessage text={save.error()} />
        <Input label={m.feld_name()} name="name" required value={props.draft.name} />
        <Input
          label={m.feld_url()}
          name="url"
          type="url"
          required
          spellcheck={false}
          autocapitalize="off"
          value={props.draft.url}
        />
        <Textarea
          label={m.feld_header()}
          name="headers"
          rows={2}
          value={props.draft.headers}
          hint={props.webhook ? m.header_hinweis_bearbeiten() : m.header_hinweis_neu()}
        />
        <Input
          label={m.feld_datei_feld()}
          name="fileField"
          required
          spellcheck={false}
          autocapitalize="off"
          value={props.draft.fileField}
        />
        <Textarea
          label={m.feld_parameter()}
          name="params"
          rows={4}
          value={props.draft.params}
          hint={m.parameter_hinweis()}
        />
        <label class="flex min-h-9 items-center gap-2">
          <input
            type="checkbox"
            name="enabled"
            class="size-4 accent-primary"
            checked={props.webhook?.enabled ?? true}
          />
          {m.eingeschaltet()}
        </label>
        <PlaceholderList placeholders={props.placeholders} />
      </form>
      <Show when={confirmDelete() && props.webhook}>
        {(webhook) => (
          <ConfirmDialog
            title={m.ziel_loeschen_titel()}
            text={m.ziel_loeschen_frage({ name: webhook().name })}
            confirmLabel={m.loeschen()}
            onCancel={() => setConfirmDelete(false)}
            onConfirm={async () => {
              await api.deleteWebhook(webhook().id);
              props.onDone();
            }}
          />
        )}
      </Show>
    </Dialog>
  );
};
