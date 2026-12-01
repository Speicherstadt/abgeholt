import { createMemo, createSignal, For, Loading, refresh, Show } from "solid-js";
import { api, type Delivery, datum, type Webhook, zeit } from "../api.ts";
import { Button } from "../components/button.tsx";
import { Dialog } from "../components/dialog.tsx";
import { Input } from "../components/input.tsx";
import { Table, Tbody, Td, Th, Thead, Tr } from "../components/table.tsx";
import { m } from "../paraglide/messages.js";
import { Abschnitt, DeliveryBadge, Fehler, Leer, meldung, Textarea } from "./Teile.tsx";

/** Einstellung für Haben (docs/plan.md): POST /api/v1/belege mit einem Token mit belege:anlegen */
const habenVorlage = () => ({
  name: "Haben",
  url: "https://<haben>/api/v1/belege",
  headers: `Authorization: Bearer ${m.haben_token_platzhalter()}`,
  fileField: "datei",
  params:
    "externalSource=abgeholt\nexternalId={{recipe}}:{{invoice_id}}\ndateiname={{recipe}} {{date}} {{invoice_id}}",
});

/** Beschreibung je Platzhalter in der Sprache der Oberfläche; unbekannte zeigen den Text vom Server */
const platzhalterText: Record<string, () => string> = {
  recipe: m.platzhalter_recipe,
  recipe_name: m.platzhalter_recipe_name,
  account: m.platzhalter_account,
  invoice_id: m.platzhalter_invoice_id,
  date: m.platzhalter_date,
  title: m.platzhalter_title,
  filename: m.platzhalter_filename,
};

type Entwurf = { name: string; url: string; headers: string; fileField: string; params: string };

export const Weitergabe = () => {
  const webhooks = createMemo(() => api.webhooks());
  const deliveries = createMemo(() => api.deliveries());
  const [formular, setFormular] = createSignal<{
    webhook: Webhook | null;
    entwurf: Entwurf;
  } | null>(null);
  const [fehler, setFehler] = createSignal<string | null>(null);
  const [hinweis, setHinweis] = createSignal<string | null>(null);

  const neuLaden = () => {
    refresh(webhooks);
    refresh(deliveries);
  };
  const handle = (fn: () => Promise<unknown>) => async () => {
    setFehler(null);
    try {
      await fn();
      neuLaden();
    } catch (error) {
      setFehler(meldung(error));
    }
  };

  return (
    <div class="flex flex-col gap-8">
      <Abschnitt
        titel={m.webhooks_titel()}
        aktion={
          <div class="flex gap-2">
            <Button
              variant="outline"
              onClick={() => setFormular({ webhook: null, entwurf: habenVorlage() })}
            >
              {m.haben_anbinden()}
            </Button>
            <Button
              onClick={() =>
                setFormular({
                  webhook: null,
                  entwurf: { name: "", url: "", headers: "", fileField: "file", params: "" },
                })
              }
            >
              {m.ziel_anlegen()}
            </Button>
          </div>
        }
      >
        <p class="text-muted-foreground">{m.webhooks_intro()}</p>
        <Fehler text={fehler()} />
        <Show when={hinweis()}>
          <p role="status" class="text-muted-foreground">
            {hinweis()}
          </p>
        </Show>
        <Loading fallback={<p class="text-muted-foreground">{m.laedt()}</p>}>
          <Show when={webhooks().data.length > 0} fallback={<Leer>{m.webhooks_leer()}</Leer>}>
            <Table beschriftung={m.webhooks_beschriftung()}>
              <Thead>
                <Tr>
                  <Th>{m.spalte_name()}</Th>
                  <Th>{m.spalte_url()}</Th>
                  <Th>{m.spalte_zustellungen()}</Th>
                  <Th class="text-end">{m.spalte_aktionen()}</Th>
                </Tr>
              </Thead>
              <Tbody>
                <For each={webhooks().data}>
                  {(webhook) => (
                    <Tr>
                      <Td class="font-medium">
                        {webhook.name}
                        <Show when={!webhook.enabled}>
                          <span class="text-muted-foreground"> {m.ziel_aus()}</span>
                        </Show>
                      </Td>
                      <Td class="max-w-80 truncate font-mono text-[12px]">{webhook.url}</Td>
                      <Td class="text-muted-foreground">
                        {m.zustellungen_zahlen({
                          zugestellt: webhook.deliveries.sent ?? 0,
                          wartend: webhook.deliveries.pending ?? 0,
                          gescheitert: webhook.deliveries.failed ?? 0,
                        })}
                      </Td>
                      <Td>
                        <div class="flex justify-end gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={handle(async () => {
                              const { queued } = await api.sendExisting(webhook.id);
                              setHinweis(
                                m.vorhandene_eingereiht({ anzahl: queued, ziel: webhook.name }),
                              );
                            })}
                          >
                            {m.vorhandene_senden()}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setFormular({
                                webhook,
                                entwurf: {
                                  name: webhook.name,
                                  url: webhook.url,
                                  // Werte gibt die API nicht heraus: leer = unverändert
                                  headers: webhook.headerNames.map((n) => `${n}: `).join("\n"),
                                  fileField: webhook.fileField,
                                  params: Object.entries(webhook.params)
                                    .map(([k, v]) => `${k}=${v}`)
                                    .join("\n"),
                                },
                              })
                            }
                          >
                            {m.bearbeiten()}
                          </Button>
                        </div>
                      </Td>
                    </Tr>
                  )}
                </For>
              </Tbody>
            </Table>
          </Show>
          <Show when={formular()}>
            {(f) => (
              <WebhookFormular
                webhook={f().webhook}
                entwurf={f().entwurf}
                placeholders={webhooks().placeholders}
                onFertig={() => {
                  setFormular(null);
                  neuLaden();
                }}
              />
            )}
          </Show>
        </Loading>
      </Abschnitt>

      <Abschnitt
        titel={m.zustellungen_titel()}
        aktion={
          <Button size="sm" variant="outline" onClick={neuLaden}>
            {m.aktualisieren()}
          </Button>
        }
      >
        <Loading fallback={<p class="text-muted-foreground">{m.laedt()}</p>}>
          <Show when={deliveries().length > 0} fallback={<Leer>{m.zustellungen_leer()}</Leer>}>
            <Table beschriftung={m.zustellungen_titel()}>
              <Thead>
                <Tr>
                  <Th>{m.spalte_rechnung()}</Th>
                  <Th>{m.spalte_ziel()}</Th>
                  <Th>{m.spalte_stand()}</Th>
                  <Th>{m.spalte_versuche()}</Th>
                  <Th>{m.spalte_antwort()}</Th>
                  <Th class="text-end">{m.spalte_aktion()}</Th>
                </Tr>
              </Thead>
              <Tbody>
                <For each={deliveries()}>
                  {(d) => (
                    <Tr>
                      <Td>
                        {d.recipeId} {d.externalInvoiceId}
                        <span class="text-muted-foreground"> · {datum(d.date)}</span>
                      </Td>
                      <Td>{webhooks().data.find((w) => w.id === d.webhookId)?.name ?? "–"}</Td>
                      <Td>
                        <DeliveryBadge status={d.status} />
                      </Td>
                      <Td>{d.attempts}</Td>
                      <Td class="max-w-96 text-muted-foreground">
                        <Antwort delivery={d} />
                      </Td>
                      <Td class="text-end">
                        <Show when={d.status !== "sent"}>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={handle(() => api.retryDelivery(d.id))}
                          >
                            {m.jetzt_senden()}
                          </Button>
                        </Show>
                      </Td>
                    </Tr>
                  )}
                </For>
              </Tbody>
            </Table>
          </Show>
        </Loading>
      </Abschnitt>
    </div>
  );
};

const Antwort = (props: { delivery: Delivery }) => (
  <span class="line-clamp-2 break-all">
    {props.delivery.status === "sent"
      ? `HTTP ${props.delivery.responseStatus} · ${zeit(props.delivery.deliveredAt)}`
      : props.delivery.lastError
        ? `${props.delivery.lastError}${props.delivery.status === "pending" ? ` · ${m.naechster_versuch({ zeit: zeit(props.delivery.nextAttemptAt) })}` : ""}`
        : m.naechster_versuch({ zeit: zeit(props.delivery.nextAttemptAt) })}
  </span>
);

/** „Name: Wert“ bzw. „name=wert“ je Zeile in ein Objekt */
const zeilen = (text: string, trenner: ":" | "=") =>
  Object.fromEntries(
    text
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const i = line.indexOf(trenner);
        return i < 0 ? [line, ""] : [line.slice(0, i).trim(), line.slice(i + 1).trim()];
      }),
  ) as Record<string, string>;

const WebhookFormular = (props: {
  webhook: Webhook | null;
  entwurf: Entwurf;
  placeholders: Record<string, string>;
  onFertig: () => void;
}) => {
  const [fehler, setFehler] = createSignal<string | null>(null);

  const speichern = async (event: SubmitEvent) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    const body = {
      name: String(form.get("name")),
      url: String(form.get("url")),
      fileField: String(form.get("fileField")),
      headers: zeilen(String(form.get("headers") ?? ""), ":"),
      params: zeilen(String(form.get("params") ?? ""), "="),
      enabled: form.get("enabled") === "on",
    };
    try {
      if (props.webhook) await api.updateWebhook(props.webhook.id, body);
      else await api.createWebhook(body);
      props.onFertig();
    } catch (error) {
      setFehler(meldung(error));
    }
  };

  const loeschen = async () => {
    if (!props.webhook || !confirm(m.ziel_loeschen_frage({ name: props.webhook.name }))) return;
    await api.deleteWebhook(props.webhook.id);
    props.onFertig();
  };

  return (
    <Dialog
      offen
      titel={props.webhook ? m.ziel_bearbeiten() : m.ziel_anlegen()}
      onSchliessen={props.onFertig}
      aktionen={
        <>
          <Show when={props.webhook}>
            <Button variant="ghost" class="me-auto text-danger" onClick={loeschen}>
              {m.loeschen()}
            </Button>
          </Show>
          <Button variant="outline" onClick={props.onFertig}>
            {m.abbrechen()}
          </Button>
          <Button type="submit" form="webhook-formular">
            {m.speichern()}
          </Button>
        </>
      }
    >
      <form id="webhook-formular" class="flex flex-col gap-4" onSubmit={speichern}>
        <Fehler text={fehler()} />
        <Input label={m.feld_name()} name="name" required value={props.entwurf.name} />
        <Input label={m.feld_url()} name="url" required value={props.entwurf.url} />
        <Textarea
          label={m.feld_header()}
          name="headers"
          value={props.entwurf.headers}
          rows={2}
          hinweis={props.webhook ? m.header_hinweis_bearbeiten() : m.header_hinweis_neu()}
        />
        <Input
          label={m.feld_datei_feld()}
          name="fileField"
          required
          value={props.entwurf.fileField}
        />
        <Textarea
          label={m.feld_parameter()}
          name="params"
          value={props.entwurf.params}
          rows={4}
          hinweis={m.parameter_hinweis()}
        />
        <label class="flex items-center gap-2">
          <input type="checkbox" name="enabled" checked={props.webhook?.enabled ?? true} />
          {m.eingeschaltet()}
        </label>
        <details class="text-muted-foreground">
          <summary class="cursor-pointer">{m.platzhalter()}</summary>
          <dl class="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            <For each={Object.entries(props.placeholders)}>
              {([name, text]) => (
                <>
                  <dt class="font-mono text-[12px]">{`{{${name}}}`}</dt>
                  <dd>{platzhalterText[name]?.() ?? text}</dd>
                </>
              )}
            </For>
          </dl>
        </details>
      </form>
    </Dialog>
  );
};
