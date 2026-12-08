/**
 * Die Ziele in der Kontenliste (#64): am Computer je Ziel eine Spalte hinter „Letzter Abruf“ mit einem Haken je Konto,
 * oben der Haken mit drei Zuständen und unten „Ziel bekommt“; am Handy unter jedem Konto „Geht an“ und einmal oben
 * „Alle Konten an dieses Ziel“. Ein Klick speichert sofort. Fielen dabei wartende oder gescheiterte Zustellungen weg,
 * fragt erst eine Rückfrage mit der Anzahl (der Server antwortet dann mit 409).
 */
import { createSignal, For, Show } from "solid-js";
import { type Account, api, type Webhook } from "../api.ts";
import { Badge } from "../components/badge.tsx";
import { m } from "../paraglide/messages.js";
import { afterAllClick, receives, type Tri, triState } from "../target-selection.ts";
import { ConfirmDialog, createAction, ErrorMessage } from "./Shared.tsx";
import { selectionCount, TriCheckbox } from "./TargetAccounts.tsx";

type Save = (discardOpen: boolean) => Promise<unknown>;

type Discard = { count: number; withoutAccount: number };

/** Die Rückfrage des Servers (409): wie viele Zustellungen wegfielen, davon wie viele von Rechnungen ohne Konto */
const discardOf = (error: unknown): Discard | null => {
  const e = error as { messageCode?: string; params?: { count?: number; withoutAccount?: number } };
  if (e?.messageCode !== "target_discards_open_deliveries") return null;
  return { count: e.params?.count ?? 0, withoutAccount: e.params?.withoutAccount ?? 0 };
};

/** Text der Rückfrage; Zustellungen von Rechnungen ohne Konto nennt er eigens */
const discardText = (d: Discard, target: string) =>
  [
    m.target_accounts_discard_question({ count: d.count, target }),
    d.withoutAccount > 0
      ? m.target_accounts_discard_without_account({ count: d.withoutAccount })
      : "",
  ]
    .filter(Boolean)
    .join(" ");

/**
 * Speichern der Haken. Solange ein Klick gespeichert wird oder die Rückfrage offen ist, sind die Haken gesperrt:
 * schnelle Klicks hintereinander gehen so nicht durcheinander.
 */
export function createTargetSelection(onSaved: () => void) {
  const action = createAction();
  const [confirm, setConfirm] = createSignal<{
    target: Webhook;
    discard: Discard;
    save: Save;
  } | null>(null);
  const run = (target: Webhook, save: Save) =>
    void action
      .run(async () => {
        try {
          await save(false);
        } catch (error) {
          const discard = discardOf(error);
          if (discard === null) throw error;
          setConfirm({ target, discard, save });
          return;
        }
        onSaved();
      })
      .then((ok) => {
        if (!ok) onSaved();
      });
  return {
    locked: () => action.running() || confirm() !== null,
    error: action.error,
    // Dieselben Regeln wie im Dialog (target-selection.ts). Ein einzelnes Konto geht als Paar-Aufruf an den Server,
    // der daraus mit derselben Regel die neue Auswahl macht: so bleibt der Klick atomar
    toggleAll: (target: Webhook) =>
      run(target, (discardOpen) =>
        api.updateWebhook(target.id, { accounts: afterAllClick(target.accounts), discardOpen }),
      ),
    toggleAccount: (target: Webhook, accountId: string) =>
      run(target, (discardOpen) =>
        api.setWebhookAccount(target.id, accountId, {
          selected: !receives(target.accounts, accountId),
          discardOpen,
        }),
      ),
    Confirm: () => (
      <Show when={confirm()}>
        {(c) => (
          <ConfirmDialog
            title={m.target_accounts_discard_title()}
            text={discardText(c().discard, c().target.name)}
            confirmLabel={m.target_accounts_discard_confirm()}
            onCancel={() => {
              setConfirm(null);
              // Nach einem Fehler beim Verwerfen kann sich etwas geändert haben (etwa das Ziel gelöscht)
              onSaved();
            }}
            onConfirm={async () => {
              // Schlägt es fehl, bleibt die Rückfrage offen und zeigt den Fehler (ConfirmDialog)
              await c().save(true);
              setConfirm(null);
              onSaved();
            }}
          />
        )}
      </Show>
    ),
  };
}

export type TargetSelection = ReturnType<typeof createTargetSelection>;

const kindLabel = (t: Webhook) =>
  [t.kind === "email" ? m.target_kind_email() : m.target_kind_webhook()]
    .concat(t.enabled ? [] : [m.target_off()])
    .join(" · ");

/** Kopf der Ziel-Spalten: Name, Art, Haken „alle“ */
export const TargetHeads = (props: { targets: Webhook[]; selection: TargetSelection }) => (
  <For each={props.targets} keyed={(t) => t.id}>
    {(t) => (
      <span class="flex min-w-0 flex-col items-center px-2 text-center">
        <span class="max-w-full truncate font-medium text-foreground" title={t().name}>
          {t().name}
        </span>
        <span>{kindLabel(t())}</span>
        <TriCheckbox
          state={triState(t().accounts)}
          label={m.target_accounts_all_for({ target: t().name })}
          class="mt-1 flex items-center gap-1.5 text-foreground"
          disabled={props.selection.locked()}
          onToggle={(e) => {
            e.preventDefault();
            props.selection.toggleAll(t());
          }}
        >
          <span aria-hidden="true">{m.target_accounts_all()}</span>
        </TriCheckbox>
      </span>
    )}
  </For>
);

/** Ein Haken je Ziel in der Zeile eines Kontos (nur am Computer) */
export const TargetCells = (props: {
  account: Account;
  targets: Webhook[];
  selection: TargetSelection;
}) => (
  <For each={props.targets} keyed={(t) => t.id}>
    {(t) => (
      <div class="hidden self-stretch items-center justify-center md:flex">
        <input
          type="checkbox"
          class="size-4 accent-primary"
          aria-label={m.target_account_for({ account: props.account.name, target: t().name })}
          checked={receives(t().accounts, props.account.id)}
          disabled={props.selection.locked()}
          onClick={(e) => {
            e.preventDefault();
            props.selection.toggleAccount(t(), props.account.id);
          }}
        />
      </div>
    )}
  </For>
);

/** Was ein Ziel bekommt, kurz; „kein Konto“ als Hinweis */
const ReceivesText = (props: { target: Webhook }) => (
  <Show
    when={triState(props.target.accounts) !== "none"}
    fallback={<Badge tone="warning">{m.target_accounts_none()}</Badge>}
  >
    <span>{selectionCount(props.target.accounts)}</span>
  </Show>
);

/** Fußzeile „Ziel bekommt“ (nur am Computer) */
export const TargetFooter = (props: { targets: Webhook[] }) => (
  <div class="hidden gap-x-6 border-t border-border py-2 text-meta text-muted-foreground md:col-span-full md:grid md:grid-cols-subgrid">
    <span class="sticky start-0 z-[1] bg-background ps-4">{m.target_accounts_receives()}</span>
    <span />
    <span />
    <For each={props.targets} keyed={(t) => t.id}>
      {(t) => (
        <span class="flex justify-center">
          <ReceivesText target={t()} />
        </span>
      )}
    </For>
    <span />
  </div>
);

/** Ein Haken je Ziel mit großer Fläche zum Tippen, rechts ein kurzer Hinweis (aus, einige) */
const MobileRow = (props: {
  target: Webhook;
  state: Tri;
  hint: string;
  ariaLabel?: string;
  locked: boolean;
  onToggle: () => void;
}) => (
  <TriCheckbox
    state={props.state}
    label={props.ariaLabel}
    class="flex min-h-11 items-center gap-3 border-t border-border first-of-type:border-t-0"
    disabled={props.locked}
    onToggle={(e) => {
      e.preventDefault();
      props.onToggle();
    }}
  >
    <span class="min-w-0 flex-1 truncate">{props.target.name}</span>
    <span class="text-meta text-muted-foreground">{props.hint}</span>
  </TriCheckbox>
);

/** Handy: unter einem Konto „Geht an“ mit einem Haken je Ziel */
export const MobileTargets = (props: {
  account: Account;
  targets: Webhook[];
  selection: TargetSelection;
}) => (
  <div class="rounded-md bg-muted px-3 py-2 md:hidden">
    <span class="text-meta font-medium">{m.target_accounts_goes_to()}</span>
    <For each={props.targets} keyed={(t) => t.id}>
      {(t) => (
        <MobileRow
          target={t()}
          state={receives(t().accounts, props.account.id) ? "all" : "none"}
          hint={t().enabled ? "" : m.target_off()}
          locked={props.selection.locked()}
          onToggle={() => props.selection.toggleAccount(t(), props.account.id)}
        />
      )}
    </For>
  </div>
);

const allHint = (t: Webhook) => {
  const state = triState(t.accounts);
  if (state === "some") return m.target_accounts_some();
  if (state === "none") return m.target_accounts_none();
  return t.enabled ? "" : m.target_off();
};

/** Handy: einmal über der Liste „Alle Konten an dieses Ziel“ mit den drei Zuständen */
export const MobileAllTargets = (props: { targets: Webhook[]; selection: TargetSelection }) => (
  <div class="rounded-md bg-muted px-3 py-2 md:hidden">
    <span class="text-meta font-medium">{m.target_accounts_mobile_all()}</span>
    <For each={props.targets} keyed={(t) => t.id}>
      {(t) => (
        <MobileRow
          target={t()}
          state={triState(t().accounts)}
          hint={allHint(t())}
          ariaLabel={m.target_accounts_all_for({ target: t().name })}
          locked={props.selection.locked()}
          onToggle={() => props.selection.toggleAll(t())}
        />
      )}
    </For>
  </div>
);

export const SelectionError = (props: { selection: TargetSelection }) => (
  <ErrorMessage text={props.selection.error()} />
);
