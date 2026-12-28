/**
 * „Ziel hinzufügen“: eine Liste aller Wege, zuerst die Ziel-Vorlagen aus targets/, dann „Anderes Ziel (Webhook)“ mit
 * allen Feldern und „E-Mail“. Der Dialog einer Vorlage entsteht aus der Datei, fragt nur deren Felder ab und zeigt vor
 * dem Speichern die fertige Adresse, an die Rechnungen und Token gehen, bei einer E-Mail-Vorlage Empfänger und
 * Absender.
 */
import { Mail, Send, Webhook } from "lucide";
import { createMemo, createSignal, For, Show } from "solid-js";
import { api } from "../api.ts";
import { Button } from "../components/button.tsx";
import { Dialog } from "../components/dialog.tsx";
import { Icon } from "../components/icon.tsx";
import { Input } from "../components/input.tsx";
import { DEFAULT_TARGET_KINDS, DocumentKindsField } from "../document-kinds-field.tsx";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import {
  emailFromTemplate,
  invalidFields,
  type TargetTemplate,
  type TemplateField,
  targetFromTemplate,
  templateAddresses,
  templateUrl,
} from "../target-template.ts";
import { emailDefaults, SmtpMissing } from "./EmailDialogs.tsx";
import { createAction, ErrorMessage, LoadingArea, LoadingText } from "./Shared.tsx";
import { createAccountsField } from "./TargetAccounts.tsx";

export type TargetChoice =
  | { kind: "template"; template: TargetTemplate }
  | { kind: "webhook" }
  | { kind: "email" };

/** Text einer Vorlage in der Sprache der Oberfläche */
const local = (text: { de: string; en: string }) => (getLocale() === "en" ? text.en : text.de);

/** Ein Weg in der Liste: Symbol, Name und ein Satz, die ganze Zeile ist der Knopf */
const Way = (props: { icon: typeof Mail; name: string; text: string; onChoose: () => void }) => (
  <li>
    <button
      type="button"
      class="flex w-full items-start gap-3 px-4 py-3 text-start transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground max-md:py-4"
      onClick={() => props.onChoose()}
    >
      <span class="mt-0.5 text-muted-foreground">
        <Icon icon={props.icon} />
      </span>
      <span class="flex min-w-0 flex-col gap-0.5">
        <span class="font-medium">{props.name}</span>
        <span class="text-muted-foreground">{props.text}</span>
      </span>
    </button>
  </li>
);

export const AddTargetDialog = (props: {
  onChoose: (choice: TargetChoice) => void;
  onClose: () => void;
}) => {
  const templates = createMemo(() => api.targetTemplates());
  return (
    <Dialog
      open
      title={m.target_add()}
      onClose={props.onClose}
      actions={
        <Button variant="outline" onClick={props.onClose}>
          {m.cancel()}
        </Button>
      }
    >
      <LoadingArea fallback={<LoadingText />}>
        <ul
          class="divide-y divide-border overflow-hidden rounded-lg border border-border"
          aria-label={m.target_add()}
        >
          <For each={templates().data}>
            {(t) => (
              <Way
                icon={t.kind === "webhook" ? Send : Mail}
                name={t.name}
                text={local(t.description)}
                onChoose={() => props.onChoose({ kind: "template", template: t })}
              />
            )}
          </For>
          <Way
            icon={Webhook}
            name={m.other_target()}
            text={m.other_target_text()}
            onChoose={() => props.onChoose({ kind: "webhook" })}
          />
          <Way
            icon={Mail}
            name={m.target_kind_email()}
            text={m.email_target_text()}
            onChoose={() => props.onChoose({ kind: "email" })}
          />
        </ul>
      </LoadingArea>
    </Dialog>
  );
};

const TemplateInput = (props: {
  field: TemplateField;
  error: string | undefined;
  onInput: (value: string) => void;
}) => (
  <Input
    label={local(props.field.label)}
    name={props.field.name}
    type={{ url: "url", secret: "password", text: "text", email: "email" }[props.field.type]}
    required
    autocomplete={props.field.type === "email" ? "email" : "off"}
    spellcheck="false"
    autocapitalize="off"
    error={props.error}
    placeholder={props.field.example}
    hint={props.field.hint ? local(props.field.hint) : undefined}
    onInput={(event) => props.onInput(event.currentTarget.value)}
  />
);

/** Nur E-Mail-Vorlagen: die Felder, an denen nach „Anbinden“ eine Meldung steht */
const createMarkedFields = (template: () => TargetTemplate) => {
  const [marked, setMarked] = createSignal<string[]>([]);
  return {
    error: (field: TemplateField) => {
      if (template().kind !== "email" || !marked().includes(field.name)) return undefined;
      return field.type === "email" ? m.template_email_invalid() : m.template_field_invalid();
    },
    /** Markiert die Felder und setzt den Fokus auf das erste; false, wenn alles passt */
    mark: (names: string[], form: HTMLFormElement) => {
      if (names.length === 0) return false;
      setMarked(names);
      // Mit dem Fokus liest ein Vorleseprogramm die Meldung am Feld vor
      (form.elements.namedItem(names[0] ?? "") as HTMLInputElement | null)?.focus();
      return true;
    },
    clear: (name: string) => setMarked((names) => names.filter((n) => n !== name)),
  };
};

export const TemplateDialog = (props: { template: TargetTemplate; onDone: () => void }) => {
  const [values, setValues] = createSignal<Record<string, string>>({});
  const [documentKinds, setDocumentKinds] = createSignal<string[]>(DEFAULT_TARGET_KINDS);
  const save = createAction();
  const accounts = createAccountsField();
  const marks = createMarkedFields(() => props.template);
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const invalid = invalidFields(props.template, values()).map((f) => f.name);
    if (props.template.kind === "email" && marks.mark(invalid, form)) return;
    const ok = await save.run(async () => {
      if (invalid.length > 0) throw new Error(m.template_fields_error());
      const selection = accounts.selection();
      if (selection === null) throw new Error(m.target_accounts_required());
      const template = props.template;
      const target =
        template.kind === "email"
          ? emailFromTemplate(template, values(), emailDefaults())
          : targetFromTemplate(template, values());
      await api.createWebhook({ ...target, accounts: selection, documentKinds: documentKinds() });
    });
    if (ok) props.onDone();
  };
  return (
    <Dialog
      open
      title={m.template_connect({ name: props.template.name })}
      onClose={props.onDone}
      actions={
        <>
          <Button variant="outline" onClick={props.onDone}>
            {m.cancel()}
          </Button>
          <Button
            type="submit"
            form="template-form"
            locked={save.running()}
            disabled={accounts.selection() === null}
          >
            {m.connect()}
          </Button>
        </>
      }
    >
      <form
        id="template-form"
        class="flex flex-col gap-4"
        novalidate={props.template.kind === "email"}
        onSubmit={submit}
      >
        <p class="text-muted-foreground">{local(props.template.description)}</p>
        <Show when={props.template.kind === "email"}>
          <SmtpMissing />
        </Show>
        <ErrorMessage text={save.error()} />
        <For each={props.template.fields}>
          {(field) => (
            <TemplateInput
              field={field}
              error={marks.error(field)}
              onInput={(value) => {
                setValues((v) => ({ ...v, [field.name]: value }));
                marks.clear(field.name);
              }}
            />
          )}
        </For>
        <Destination template={props.template} values={values()} />
        <DocumentKindsField
          selected={documentKinds()}
          onChange={(next) => setDocumentKinds(next)}
        />
        <accounts.Field />
      </form>
    </Dialog>
  );
};

/**
 * Eine Adresse der Vorschau, als Code, damit man sie Zeichen für Zeichen lesen kann. Kein <output>: Als Live-Region
 * läse ein Vorleseprogramm bei jedem Tastendruck mit.
 */
const Value = (props: { text: string }) => (
  <span class="font-mono text-meta wrap-anywhere" translate="no">
    {props.text}
  </span>
);

/** Eine E-Mail-Adresse der Vorschau; solange ein Feld darin leer ist, ein Satz statt {{feld}} */
const MailAddress = (props: { text: string }) => (
  <Show
    when={!props.text.includes("{{")}
    fallback={<span class="text-meta">{m.email_address_open()}</span>}
  >
    <Value text={props.text} />
  </Show>
);

/** Empfänger und Absender einer E-Mail-Vorlage */
const Addresses = (props: { to: string; from: string | null }) => (
  <dl class="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3">
    <dt class="text-meta text-muted-foreground">{m.email_to()}</dt>
    <dd>
      <MailAddress text={props.to} />
    </dd>
    <dt class="text-meta text-muted-foreground">{m.email_sender()}</dt>
    <dd>
      <Show when={props.from} fallback={<span class="text-meta">{m.email_sender_account()}</span>}>
        {(from) => <MailAddress text={from()} />}
      </Show>
    </dd>
  </dl>
);

/** Vor dem Speichern sichtbar, wohin die Rechnungen gehen (aus Vorlage und Eingabe zusammengesetzt) */
const Destination = (props: { template: TargetTemplate; values: Record<string, string> }) => (
  <div class="flex flex-col gap-1 rounded-md bg-muted px-3 py-2">
    {props.template.kind === "email" ? (
      <>
        <span class="text-meta text-muted-foreground">{m.template_destination_email()}</span>
        <Addresses {...templateAddresses(props.template, props.values)} />
      </>
    ) : (
      <>
        <span class="text-meta text-muted-foreground">{m.template_destination()}</span>
        <Value text={templateUrl(props.template, props.values)} />
      </>
    )}
  </div>
);
