import { Download, Search } from "lucide";
import { createMemo, createSignal, For, Loading, Show } from "solid-js";
import {
  api,
  datum,
  euro,
  fileUrl,
  herunterladen,
  type Invoice,
  monat,
  RECHNUNGEN_GRENZE,
  zeit,
} from "../api.ts";
import { Badge } from "../components/badge.tsx";
import { Button, knopf } from "../components/button.tsx";
import { cn } from "../components/cn.ts";
import { Dialog } from "../components/dialog.tsx";
import { Icon } from "../components/icon.tsx";
import { Input } from "../components/input.tsx";
import { Select } from "../components/select.tsx";
import { Table, Tbody, Td, Th, Thead, Tr } from "../components/table.tsx";
import { geheZu } from "../navigation.ts";
import { m } from "../paraglide/messages.js";
import { Kopf, Laedt, Leer } from "./Teile.tsx";

/** So viele Zeilen auf einmal; „Mehr anzeigen“ holt die nächsten */
const SCHRITT = 100;

/** Summe je Währung, „123,45 € · 12,00 $“ */
const summen = (liste: Invoice[]) => {
  const je = new Map<string, number>();
  for (const i of liste) {
    if (i.total === null) continue;
    const w = i.currency ?? "EUR";
    je.set(w, (je.get(w) ?? 0) + i.total);
  }
  return [...je].map(([w, cents]) => euro(cents, w)).join(" · ");
};

export const Rechnungen = () => {
  const invoices = createMemo(() => api.invoices());
  const accounts = createMemo(() => api.accounts());
  const [gewaehlt, setGewaehlt] = createSignal<Invoice | null>(null);
  const [suche, setSuche] = createSignal("");
  const [konto, setKonto] = createSignal("");
  const [zeitraum, setZeitraum] = createSignal("");
  const [anzahl, setAnzahl] = createSignal(SCHRITT);

  const kontoName = (id: string | null) => accounts().find((a) => a.id === id)?.name ?? "";
  const monate = createMemo(() => [...new Set(invoices().data.map((i) => i.date.slice(0, 7)))]);
  const treffer = createMemo(() => {
    const q = suche().trim().toLowerCase();
    return invoices().data.filter(
      (i) =>
        (!konto() || i.accountId === konto()) &&
        (!zeitraum() || i.date.startsWith(zeitraum())) &&
        (!q ||
          [i.invoiceId, i.title ?? "", kontoName(i.accountId)].some((t) =>
            t.toLowerCase().includes(q),
          )),
    );
  });
  const filtern = (fn: () => void) => {
    fn();
    setAnzahl(SCHRITT);
  };

  return (
    <>
      <Kopf titel={m.rechnungen_titel()} beschreibung={m.rechnungen_intro()} />
      <Loading fallback={<Laedt />}>
        <Show
          when={invoices().data.length > 0}
          fallback={
            <Leer>
              {m.rechnungen_leer()}{" "}
              <button
                type="button"
                class="font-medium text-foreground underline underline-offset-2"
                onClick={() => geheZu("konten")}
              >
                {m.zu_den_konten()}
              </button>
            </Leer>
          }
        >
          <div class="flex flex-col gap-4">
            <div class="grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
              <div class="relative">
                <Input
                  label={m.suchen()}
                  type="search"
                  placeholder={m.suchen_platzhalter()}
                  spellcheck={false}
                  autocapitalize="off"
                  class="[&_input]:ps-9"
                  value={suche()}
                  onInput={(e) => filtern(() => setSuche(e.currentTarget.value))}
                />
                <Icon
                  icon={Search}
                  class="pointer-events-none absolute start-3 bottom-2.5 text-muted-foreground max-md:bottom-3.5"
                />
              </div>
              <Select
                label={m.spalte_konto()}
                onChange={(e) => filtern(() => setKonto(e.currentTarget.value))}
              >
                <option value="">{m.alle_konten()}</option>
                <For each={accounts()}>{(a) => <option value={a.id}>{a.name}</option>}</For>
              </Select>
              <Select
                label={m.monat()}
                onChange={(e) => filtern(() => setZeitraum(e.currentTarget.value))}
              >
                <option value="">{m.alle_monate()}</option>
                <For each={monate()}>{(mo) => <option value={mo}>{monat(mo)}</option>}</For>
              </Select>
            </div>
            <p class="text-muted-foreground tabular-nums" aria-live="polite">
              {m.rechnungen_anzahl({ anzahl: treffer().length })}
              <Show when={summen(treffer())}>{(s) => ` · ${s()}`}</Show>
              <Show when={invoices().total > RECHNUNGEN_GRENZE}>
                {` · ${m.rechnungen_neueste({ anzahl: RECHNUNGEN_GRENZE })}`}
              </Show>
            </p>
            <Show when={treffer().length > 0} fallback={<Leer>{m.keine_treffer()}</Leer>}>
              <div class="rounded-lg border border-border">
                <Table beschriftung={m.rechnungen_beschriftung()}>
                  <Thead>
                    <Tr>
                      <Th class="ps-4">{m.spalte_datum()}</Th>
                      <Th>{m.spalte_konto()}</Th>
                      <Th>{m.spalte_nummer()}</Th>
                      <Th>{m.spalte_titel()}</Th>
                      <Th class="text-end">{m.spalte_betrag()}</Th>
                      <Th>{m.spalte_weitergabe()}</Th>
                      <Th class="pe-4 text-end">
                        <span class="sr-only">{m.herunterladen()}</span>
                      </Th>
                    </Tr>
                  </Thead>
                  <Tbody>
                    <For each={treffer().slice(0, anzahl())}>
                      {(invoice) => (
                        <Zeile
                          invoice={invoice}
                          konto={kontoName(invoice.accountId)}
                          gewaehlt={gewaehlt()?.id === invoice.id}
                          onWaehlen={() => setGewaehlt(invoice)}
                        />
                      )}
                    </For>
                  </Tbody>
                </Table>
              </div>
              <Show when={treffer().length > anzahl()}>
                <Button
                  variant="outline"
                  class="self-center"
                  onClick={() => setAnzahl((n) => n + SCHRITT)}
                >
                  {m.mehr_anzeigen({ anzahl: Math.min(SCHRITT, treffer().length - anzahl()) })}
                </Button>
              </Show>
            </Show>
          </div>
        </Show>
      </Loading>
      <Show when={gewaehlt()}>
        {(invoice) => <Vorschau invoice={invoice()} onSchliessen={() => setGewaehlt(null)} />}
      </Show>
    </>
  );
};

const Zeile = (props: {
  invoice: Invoice;
  konto: string;
  gewaehlt: boolean;
  onWaehlen: () => void;
}) => (
  <Tr
    class={cn("cursor-pointer hover:bg-accent", props.gewaehlt && "bg-accent")}
    onClick={props.onWaehlen}
  >
    <Td class="ps-4 whitespace-nowrap">{datum(props.invoice.date)}</Td>
    <Td class="max-w-48 truncate">{props.konto}</Td>
    <Td class="whitespace-nowrap">
      <button
        type="button"
        translate="no"
        class="font-mono text-meta font-medium underline-offset-2 hover:underline"
        onClick={(e) => {
          e.stopPropagation();
          props.onWaehlen();
        }}
      >
        {props.invoice.invoiceId}
      </button>
    </Td>
    <Td class="max-w-72 truncate text-muted-foreground" title={props.invoice.title ?? undefined}>
      {props.invoice.title ?? ""}
    </Td>
    <Td class="whitespace-nowrap text-end">{euro(props.invoice.total, props.invoice.currency)}</Td>
    <Td>
      <Weitergabe invoice={props.invoice} />
    </Td>
    <Td class="pe-4 text-end">
      <button
        type="button"
        aria-label={m.herunterladen_nummer({ nummer: props.invoice.invoiceId })}
        title={m.herunterladen()}
        class={cn(knopf({ variant: "icon", size: "sm" }), "size-8 px-0! max-md:size-11")}
        onClick={(e) => {
          e.stopPropagation();
          herunterladen(props.invoice.id);
        }}
      >
        <Icon icon={Download} />
      </button>
    </Td>
  </Tr>
);

const Vorschau = (props: { invoice: Invoice; onSchliessen: () => void }) => (
  <Dialog
    offen
    breite="breit"
    titel={m.rechnung_titel({ nummer: props.invoice.invoiceId })}
    onSchliessen={props.onSchliessen}
    aktionen={
      <>
        <Button variant="outline" onClick={props.onSchliessen}>
          {m.schliessen()}
        </Button>
        <Button onClick={() => herunterladen(props.invoice.id)}>
          <Icon icon={Download} />
          {m.herunterladen()}
        </Button>
      </>
    }
  >
    <div class="flex flex-col gap-3">
      <p class="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
        <Badge>{props.invoice.kind.toUpperCase()}</Badge>
        <span>{datum(props.invoice.date)}</span>
        <Show when={props.invoice.total !== null}>
          <span>· {euro(props.invoice.total, props.invoice.currency)}</span>
        </Show>
        <span>· {m.abgeholt_am({ zeit: zeit(props.invoice.fetchedAt) })}</span>
      </p>
      <iframe
        title={m.rechnung_titel({ nummer: props.invoice.invoiceId })}
        src={fileUrl(props.invoice.id)}
        class="h-[70dvh] w-full rounded-md border border-border bg-white"
      />
    </div>
  </Dialog>
);

const Weitergabe = (props: { invoice: Invoice }) => {
  const zaehlen = (status: string) =>
    props.invoice.deliveries.filter((d) => d.status === status).length;
  return (
    <Show
      when={props.invoice.deliveries.length > 0}
      fallback={<span class="text-muted-foreground">–</span>}
    >
      <span class="flex gap-1">
        <Show when={zaehlen("sent")}>
          <Badge ton="success">{m.anzahl_zugestellt({ anzahl: zaehlen("sent") })}</Badge>
        </Show>
        <Show when={zaehlen("pending")}>
          <Badge ton="warning">{m.anzahl_wartet({ anzahl: zaehlen("pending") })}</Badge>
        </Show>
        <Show when={zaehlen("failed")}>
          <Badge ton="danger">{m.anzahl_gescheitert({ anzahl: zaehlen("failed") })}</Badge>
        </Show>
      </span>
    </Show>
  );
};
