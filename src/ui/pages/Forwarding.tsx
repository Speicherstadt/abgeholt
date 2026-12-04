import { Archive, Pencil, Plus, RefreshCw, Send } from "lucide";
import { createMemo, createSignal, For, Loading, refresh, Show } from "solid-js";
import { api, type Delivery, formatDate, formatDateTime, type Webhook } from "../api.ts";
import { Badge } from "../components/badge.tsx";
import { Button } from "../components/button.tsx";
import { Icon } from "../components/icon.tsx";
import { Table, Tbody, Td, Th, Thead, Tr } from "../components/table.tsx";
import { refreshOverview } from "../overview.ts";
import { m } from "../paraglide/messages.js";
import {
  createAction,
  DeliveryBadge,
  Empty,
  ErrorMessage,
  LoadingText,
  PageHeader,
  Panel,
  Section,
  StatusMessage,
} from "./Shared.tsx";
import {
  type Draft,
  draftFrom,
  emptyDraft,
  type Template,
  TemplateDialog,
  WebhookForm,
} from "./WebhookDialogs.tsx";

/** Was Handeln braucht zuerst (gescheitert, wartend), dann die neuesten */
const RANK = { failed: 0, pending: 1, sent: 2 } as const;
const sorted = (list: Delivery[]) =>
  [...list].sort(
    (a, b) => RANK[a.status] - RANK[b.status] || b.createdAt.localeCompare(a.createdAt),
  );

type FormState =
  | { kind: "template"; template: Template }
  | { kind: "target"; webhook: Webhook | null; draft: Draft };

export const Forwarding = () => {
  const webhooks = createMemo(() => api.webhooks());
  const deliveries = createMemo(() => api.deliveries());
  const [form, setForm] = createSignal<FormState | null>(null);
  const [notice, setNotice] = createSignal<string | null>(null);
  const action = createAction();

  const reload = () => {
    refresh(webhooks);
    refresh(deliveries);
    void refreshOverview();
  };
  const runAction = (fn: () => Promise<unknown>) => {
    setNotice(null);
    void action.run(fn).then(reload);
  };
  const done = () => {
    setForm(null);
    reload();
  };

  return (
    <>
      <PageHeader
        title={m.weitergabe_titel()}
        description={m.weitergabe_intro()}
        actions={
          <>
            <Button
              variant="outline"
              onClick={() => setForm({ kind: "target", webhook: null, draft: emptyDraft() })}
            >
              <Icon icon={Plus} />
              {m.anderes_ziel()}
            </Button>
            <Button
              variant="outline"
              onClick={() => setForm({ kind: "template", template: "belegt" })}
            >
              <Icon icon={Archive} />
              {m.belegt_anbinden()}
            </Button>
            <Button onClick={() => setForm({ kind: "template", template: "haben" })}>
              <Icon icon={Send} />
              {m.haben_anbinden()}
            </Button>
          </>
        }
      />
      <ErrorMessage text={action.error()} />
      <StatusMessage text={notice()} />
      <Loading fallback={<LoadingText />}>
        <Section title={m.ziele_titel()}>
          <Show when={webhooks().data.length > 0} fallback={<Empty>{m.webhooks_leer()}</Empty>}>
            <Panel>
              <ul class="divide-y divide-border" aria-label={m.ziele_titel()}>
                <For each={webhooks().data}>
                  {(webhook) => (
                    <Target
                      webhook={webhook}
                      locked={action.running()}
                      onSend={() =>
                        runAction(async () => {
                          const { queued } = await api.sendExisting(webhook.id);
                          setNotice(
                            m.vorhandene_eingereiht({ anzahl: queued, ziel: webhook.name }),
                          );
                        })
                      }
                      onEdit={() => setForm({ kind: "target", webhook, draft: draftFrom(webhook) })}
                    />
                  )}
                </For>
              </ul>
            </Panel>
          </Show>
        </Section>
        <Section
          title={m.zustellungen_titel()}
          action={
            <Button size="sm" variant="outline" onClick={reload}>
              <Icon icon={RefreshCw} />
              {m.aktualisieren()}
            </Button>
          }
        >
          <Show when={deliveries().length > 0} fallback={<Empty>{m.zustellungen_leer()}</Empty>}>
            <div class="rounded-lg border border-border">
              <Table caption={m.zustellungen_titel()}>
                <Thead>
                  <Tr>
                    <Th class="ps-4">{m.spalte_rechnung()}</Th>
                    <Th>{m.spalte_ziel()}</Th>
                    <Th>{m.spalte_stand()}</Th>
                    <Th class="text-end">{m.spalte_versuche()}</Th>
                    <Th>{m.spalte_antwort()}</Th>
                    <Th class="pe-4 text-end">
                      <span class="sr-only">{m.spalte_aktion()}</span>
                    </Th>
                  </Tr>
                </Thead>
                <Tbody>
                  <For each={sorted(deliveries())}>
                    {(d) => (
                      <DeliveryRow
                        delivery={d}
                        target={webhooks().data.find((w) => w.id === d.webhookId)?.name ?? "–"}
                        locked={action.running()}
                        onSend={() => runAction(() => api.retryDelivery(d.id))}
                      />
                    )}
                  </For>
                </Tbody>
              </Table>
            </div>
          </Show>
        </Section>
        <Show when={form()}>
          {(f) => {
            const current = f();
            return current.kind === "template" ? (
              <TemplateDialog template={current.template} onDone={done} />
            ) : (
              <WebhookForm
                webhook={current.webhook}
                draft={current.draft}
                placeholders={webhooks().placeholders}
                onDone={done}
              />
            );
          }}
        </Show>
      </Loading>
    </>
  );
};

const Target = (props: {
  webhook: Webhook;
  locked: boolean;
  onSend: () => void;
  onEdit: () => void;
}) => (
  <li class="grid gap-x-4 gap-y-2 px-4 py-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
    <div class="flex min-w-0 flex-col gap-0.5">
      <span class="flex flex-wrap items-center gap-2">
        <span class="font-medium">{props.webhook.name}</span>
        <Show when={!props.webhook.enabled}>
          <Badge>{m.ziel_aus()}</Badge>
        </Show>
      </span>
      <span
        class="truncate font-mono text-meta text-muted-foreground"
        title={props.webhook.url}
        translate="no"
      >
        {props.webhook.url}
      </span>
      <span class="text-meta text-muted-foreground">
        {m.zustellungen_zahlen({
          zugestellt: props.webhook.deliveries.sent ?? 0,
          wartend: props.webhook.deliveries.pending ?? 0,
          gescheitert: props.webhook.deliveries.failed ?? 0,
        })}
      </span>
    </div>
    <div class="flex flex-wrap items-center gap-1">
      <Button size="sm" variant="outline" disabled={props.locked} onClick={props.onSend}>
        {m.vorhandene_senden()}
      </Button>
      <Button
        size="sm"
        variant="icon"
        aria-label={m.bearbeiten_fuer({ name: props.webhook.name })}
        title={m.bearbeiten()}
        onClick={props.onEdit}
      >
        <Icon icon={Pencil} />
      </Button>
    </div>
  </li>
);

const DeliveryRow = (props: {
  delivery: Delivery;
  target: string;
  locked: boolean;
  onSend: () => void;
}) => (
  <Tr>
    <Td class="ps-4">
      <span class="flex flex-col">
        <span class="font-mono text-meta font-medium whitespace-nowrap" translate="no">
          {props.delivery.externalInvoiceId}
        </span>
        <span class="text-meta text-muted-foreground whitespace-nowrap">
          {props.delivery.accountName ?? props.delivery.recipeId} ·{" "}
          {formatDate(props.delivery.date)}
        </span>
      </span>
    </Td>
    <Td class="whitespace-nowrap">{props.target}</Td>
    <Td>
      <DeliveryBadge status={props.delivery.status} />
    </Td>
    <Td class="text-end">{props.delivery.attempts}</Td>
    <Td class="min-w-56 max-w-96 text-muted-foreground">
      <DeliveryResponse delivery={props.delivery} />
    </Td>
    <Td class="pe-4 text-end">
      <Show when={props.delivery.status !== "sent"}>
        <Button size="sm" variant="outline" disabled={props.locked} onClick={props.onSend}>
          {m.jetzt_senden()}
        </Button>
      </Show>
    </Td>
  </Tr>
);

const DeliveryResponse = (props: { delivery: Delivery }) => {
  const d = () => props.delivery;
  const nextAttempt = () => m.naechster_versuch({ zeit: formatDateTime(d().nextAttemptAt) });
  return (
    <span class="line-clamp-2 break-words" title={d().lastError ?? undefined}>
      {d().status === "sent"
        ? m.angenommen_am({ zeit: formatDateTime(d().deliveredAt) })
        : [d().lastError, d().status === "pending" ? nextAttempt() : null]
            .filter(Boolean)
            .join(" · ")}
    </span>
  );
};
