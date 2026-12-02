import { Archive, Pencil, Plus, RefreshCw, Send } from "lucide";
import { createMemo, createSignal, For, Loading, refresh, Show } from "solid-js";
import { api, type Delivery, datum, type Webhook, zeit } from "../api.ts";
import { Badge } from "../components/badge.tsx";
import { Button } from "../components/button.tsx";
import { Icon } from "../components/icon.tsx";
import { Table, Tbody, Td, Th, Thead, Tr } from "../components/table.tsx";
import { m } from "../paraglide/messages.js";
import { ueberblickNeu } from "../ueberblick.ts";
import {
  Abschnitt,
  aktion,
  DeliveryBadge,
  Fehler,
  Flaeche,
  Kopf,
  Laedt,
  Leer,
  Meldung,
} from "./Teile.tsx";
import {
  type Entwurf,
  entwurfVon,
  leererEntwurf,
  type Vorlage,
  VorlageDialog,
  WebhookFormular,
} from "./WebhookDialoge.tsx";

/** Was Handeln braucht zuerst (gescheitert, wartend), dann die neuesten */
const rang = { failed: 0, pending: 1, sent: 2 } as const;
const sortiert = (liste: Delivery[]) =>
  [...liste].sort(
    (a, b) => rang[a.status] - rang[b.status] || b.createdAt.localeCompare(a.createdAt),
  );

type Formular =
  | { art: "vorlage"; vorlage: Vorlage }
  | { art: "ziel"; webhook: Webhook | null; entwurf: Entwurf };

export const Weitergabe = () => {
  const webhooks = createMemo(() => api.webhooks());
  const deliveries = createMemo(() => api.deliveries());
  const [formular, setFormular] = createSignal<Formular | null>(null);
  const [hinweis, setHinweis] = createSignal<string | null>(null);
  const ablauf = aktion();

  const neuLaden = () => {
    refresh(webhooks);
    refresh(deliveries);
    void ueberblickNeu();
  };
  const ausfuehren = (fn: () => Promise<unknown>) => {
    setHinweis(null);
    void ablauf.ausfuehren(fn).then(neuLaden);
  };
  const fertig = () => {
    setFormular(null);
    neuLaden();
  };

  return (
    <>
      <Kopf
        titel={m.weitergabe_titel()}
        beschreibung={m.weitergabe_intro()}
        aktionen={
          <>
            <Button
              variant="outline"
              onClick={() => setFormular({ art: "ziel", webhook: null, entwurf: leererEntwurf() })}
            >
              <Icon icon={Plus} />
              {m.anderes_ziel()}
            </Button>
            <Button
              variant="outline"
              onClick={() => setFormular({ art: "vorlage", vorlage: "belegt" })}
            >
              <Icon icon={Archive} />
              {m.belegt_anbinden()}
            </Button>
            <Button onClick={() => setFormular({ art: "vorlage", vorlage: "haben" })}>
              <Icon icon={Send} />
              {m.haben_anbinden()}
            </Button>
          </>
        }
      />
      <Fehler text={ablauf.fehler()} />
      <Meldung text={hinweis()} />
      <Loading fallback={<Laedt />}>
        <Abschnitt titel={m.ziele_titel()}>
          <Show when={webhooks().data.length > 0} fallback={<Leer>{m.webhooks_leer()}</Leer>}>
            <Flaeche>
              <ul class="divide-y divide-border" aria-label={m.ziele_titel()}>
                <For each={webhooks().data}>
                  {(webhook) => (
                    <Ziel
                      webhook={webhook}
                      gesperrt={ablauf.laeuft()}
                      onSenden={() =>
                        ausfuehren(async () => {
                          const { queued } = await api.sendExisting(webhook.id);
                          setHinweis(
                            m.vorhandene_eingereiht({ anzahl: queued, ziel: webhook.name }),
                          );
                        })
                      }
                      onBearbeiten={() =>
                        setFormular({ art: "ziel", webhook, entwurf: entwurfVon(webhook) })
                      }
                    />
                  )}
                </For>
              </ul>
            </Flaeche>
          </Show>
        </Abschnitt>
        <Abschnitt
          titel={m.zustellungen_titel()}
          aktion={
            <Button size="sm" variant="outline" onClick={neuLaden}>
              <Icon icon={RefreshCw} />
              {m.aktualisieren()}
            </Button>
          }
        >
          <Show when={deliveries().length > 0} fallback={<Leer>{m.zustellungen_leer()}</Leer>}>
            <div class="rounded-lg border border-border">
              <Table beschriftung={m.zustellungen_titel()}>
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
                  <For each={sortiert(deliveries())}>
                    {(d) => (
                      <Zustellung
                        delivery={d}
                        ziel={webhooks().data.find((w) => w.id === d.webhookId)?.name ?? "–"}
                        gesperrt={ablauf.laeuft()}
                        onSenden={() => ausfuehren(() => api.retryDelivery(d.id))}
                      />
                    )}
                  </For>
                </Tbody>
              </Table>
            </div>
          </Show>
        </Abschnitt>
        <Show when={formular()}>
          {(f) => {
            const aktuell = f();
            return aktuell.art === "vorlage" ? (
              <VorlageDialog vorlage={aktuell.vorlage} onFertig={fertig} />
            ) : (
              <WebhookFormular
                webhook={aktuell.webhook}
                entwurf={aktuell.entwurf}
                placeholders={webhooks().placeholders}
                onFertig={fertig}
              />
            );
          }}
        </Show>
      </Loading>
    </>
  );
};

const Ziel = (props: {
  webhook: Webhook;
  gesperrt: boolean;
  onSenden: () => void;
  onBearbeiten: () => void;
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
      <Button size="sm" variant="outline" disabled={props.gesperrt} onClick={props.onSenden}>
        {m.vorhandene_senden()}
      </Button>
      <Button
        size="sm"
        variant="icon"
        aria-label={m.bearbeiten_fuer({ name: props.webhook.name })}
        title={m.bearbeiten()}
        onClick={props.onBearbeiten}
      >
        <Icon icon={Pencil} />
      </Button>
    </div>
  </li>
);

const Zustellung = (props: {
  delivery: Delivery;
  ziel: string;
  gesperrt: boolean;
  onSenden: () => void;
}) => (
  <Tr>
    <Td class="ps-4">
      <span class="flex flex-col">
        <span class="font-mono text-meta font-medium whitespace-nowrap" translate="no">
          {props.delivery.externalInvoiceId}
        </span>
        <span class="text-meta text-muted-foreground whitespace-nowrap">
          {props.delivery.accountName ?? props.delivery.recipeId} · {datum(props.delivery.date)}
        </span>
      </span>
    </Td>
    <Td class="whitespace-nowrap">{props.ziel}</Td>
    <Td>
      <DeliveryBadge status={props.delivery.status} />
    </Td>
    <Td class="text-end">{props.delivery.attempts}</Td>
    <Td class="min-w-56 max-w-96 text-muted-foreground">
      <Antwort delivery={props.delivery} />
    </Td>
    <Td class="pe-4 text-end">
      <Show when={props.delivery.status !== "sent"}>
        <Button size="sm" variant="outline" disabled={props.gesperrt} onClick={props.onSenden}>
          {m.jetzt_senden()}
        </Button>
      </Show>
    </Td>
  </Tr>
);

const Antwort = (props: { delivery: Delivery }) => {
  const d = () => props.delivery;
  const naechster = () => m.naechster_versuch({ zeit: zeit(d().nextAttemptAt) });
  return (
    <span class="line-clamp-2 break-words" title={d().lastError ?? undefined}>
      {d().status === "sent"
        ? m.angenommen_am({ zeit: zeit(d().deliveredAt) })
        : [d().lastError, d().status === "pending" ? naechster() : null]
            .filter(Boolean)
            .join(" · ")}
    </span>
  );
};
