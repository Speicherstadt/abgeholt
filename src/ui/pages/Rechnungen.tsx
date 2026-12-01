import { createMemo, createSignal, For, Loading, Show } from "solid-js";
import { api, datum, euro, fileUrl, type Invoice, zeit } from "../api.ts";
import { Badge } from "../components/badge.tsx";
import { Button } from "../components/button.tsx";
import { cn } from "../components/cn.ts";
import { Table, Tbody, Td, Th, Thead, Tr } from "../components/table.tsx";
import { m } from "../paraglide/messages.js";
import { Abschnitt, Leer } from "./Teile.tsx";

export const Rechnungen = () => {
  const invoices = createMemo(() => api.invoices());
  const [gewaehlt, setGewaehlt] = createSignal<Invoice | null>(null);

  return (
    <Abschnitt titel={m.rechnungen_titel()}>
      <Loading fallback={<p class="text-muted-foreground">{m.laedt()}</p>}>
        <Show when={invoices().length > 0} fallback={<Leer>{m.rechnungen_leer()}</Leer>}>
          <Table beschriftung={m.rechnungen_beschriftung()}>
            <Thead>
              <Tr>
                <Th>{m.spalte_datum()}</Th>
                <Th>{m.spalte_rezept()}</Th>
                <Th>{m.spalte_nummer()}</Th>
                <Th>{m.spalte_titel()}</Th>
                <Th class="text-end">{m.spalte_betrag()}</Th>
                <Th>{m.spalte_datei()}</Th>
                <Th>{m.spalte_weitergabe()}</Th>
              </Tr>
            </Thead>
            <Tbody>
              <For each={invoices()}>
                {(invoice) => (
                  <Tr
                    class={cn(
                      "cursor-pointer hover:bg-accent",
                      gewaehlt()?.id === invoice.id && "bg-accent",
                    )}
                    onClick={() => setGewaehlt(invoice)}
                  >
                    <Td>{datum(invoice.date)}</Td>
                    <Td>{invoice.recipeId}</Td>
                    <Td>
                      <button
                        type="button"
                        class="font-medium underline-offset-2 hover:underline"
                        onClick={() => setGewaehlt(invoice)}
                      >
                        {invoice.invoiceId}
                      </button>
                    </Td>
                    <Td>{invoice.title ?? ""}</Td>
                    <Td class="text-end">{euro(invoice.total, invoice.currency)}</Td>
                    <Td>
                      <Badge>{invoice.kind.toUpperCase()}</Badge>
                    </Td>
                    <Td>
                      <Weitergabe invoice={invoice} />
                    </Td>
                  </Tr>
                )}
              </For>
            </Tbody>
          </Table>
        </Show>
      </Loading>
      <Show when={gewaehlt()}>
        {(invoice) => (
          <section class="flex flex-col gap-2" aria-label={m.vorschau()}>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <p>
                <span class="font-medium">{invoice().invoiceId}</span>
                <span class="text-muted-foreground">
                  {" "}
                  · {datum(invoice().date)} · {m.abgeholt_am({ zeit: zeit(invoice().fetchedAt) })}
                </span>
              </p>
              <div class="flex gap-2">
                <a
                  class="inline-flex h-8 items-center rounded-sm border border-control-border px-3 text-[12px] font-medium hover:bg-accent"
                  href={fileUrl(invoice().id, true)}
                >
                  {m.herunterladen()}
                </a>
                <Button size="sm" variant="ghost" onClick={() => setGewaehlt(null)}>
                  {m.schliessen()}
                </Button>
              </div>
            </div>
            <iframe
              title={m.rechnung_titel({ nummer: invoice().invoiceId })}
              src={fileUrl(invoice().id)}
              class="h-[80vh] w-full rounded-md border border-border bg-white"
            />
          </section>
        )}
      </Show>
    </Abschnitt>
  );
};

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
