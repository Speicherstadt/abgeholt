import {
  createEffect,
  createMemo,
  createSignal,
  For,
  Loading,
  onSettled,
  refresh,
  Show,
} from "solid-js";
import { type Account, api, zeit } from "../api.ts";
import { Button } from "../components/button.tsx";
import { Table, Tbody, Td, Th, Thead, Tr } from "../components/table.tsx";
import { m } from "../paraglide/messages.js";
import { Anmeldung, CodeDialog, Protokoll, RunSummary } from "./KontoDialoge.tsx";
import { KontoFormular } from "./KontoFormular.tsx";
import { Abschnitt, Fehler, Leer, meldung, RunBadge } from "./Teile.tsx";

export const Konten = () => {
  const recipes = createMemo(() => api.recipes());
  const accounts = createMemo(() => api.accounts());
  const [fehler, setFehler] = createSignal<string | null>(null);
  const [formular, setFormular] = createSignal<{ account: Account | null } | null>(null);
  const [details, setDetails] = createSignal<Account | null>(null);

  // Solange ein Abruf läuft, auf dich wartet oder das Login-Fenster offen ist: Stand nachfragen
  let laufend = false;
  createEffect(
    () => accounts(),
    (list) => {
      laufend = list.some(
        (a) =>
          a.lastRun?.status === "running" ||
          a.lastRun?.status === "waiting" ||
          a.login?.status === "open",
      );
    },
  );
  onSettled(() => {
    const timer = setInterval(() => {
      if (laufend) refresh(accounts);
    }, 1000);
    return () => clearInterval(timer);
  });

  const handle = (fn: () => Promise<unknown>) => async () => {
    setFehler(null);
    try {
      await fn();
      laufend = true;
      refresh(accounts);
    } catch (error) {
      setFehler(meldung(error));
    }
  };
  const abrufen = (account: Account) => handle(() => api.startRun(account.id))();
  const rezept = (account: Account) => recipes().data.find((r) => r.id === account.recipeId);

  return (
    <Abschnitt
      titel={m.konten_titel()}
      aktion={<Button onClick={() => setFormular({ account: null })}>{m.konto_anlegen()}</Button>}
    >
      <Fehler text={fehler()} />
      <Loading fallback={<p class="text-muted-foreground">{m.laedt()}</p>}>
        <Show when={accounts().length > 0} fallback={<Leer>{m.konten_leer()}</Leer>}>
          <Table beschriftung={m.konten_titel()}>
            <Thead>
              <Tr>
                <Th>{m.spalte_name()}</Th>
                <Th>{m.spalte_rezept()}</Th>
                <Th>{m.spalte_anmeldung()}</Th>
                <Th>{m.spalte_letzter_abruf()}</Th>
                <Th>{m.spalte_ergebnis()}</Th>
                <Th class="text-end">{m.spalte_aktionen()}</Th>
              </Tr>
            </Thead>
            <Tbody>
              <For each={accounts()}>
                {(account) => (
                  <Tr>
                    <Td class="font-medium">{account.name}</Td>
                    <Td>{rezept(account)?.name ?? account.recipeId}</Td>
                    <Td>
                      <Anmeldung account={account} browser={rezept(account)?.kind === "browser"} />
                    </Td>
                    <Td>
                      <Show when={account.lastRun} fallback="–">
                        {(run) => (
                          <span class="flex items-center gap-2">
                            <RunBadge status={run().status} />
                            {zeit(run().startedAt)}
                          </span>
                        )}
                      </Show>
                    </Td>
                    <Td>
                      <Show when={account.lastRun}>{(run) => <RunSummary run={run()} />}</Show>
                    </Td>
                    <Td>
                      <div class="flex justify-end gap-2">
                        <Button
                          size="sm"
                          disabled={
                            account.lastRun?.status === "running" ||
                            account.lastRun?.status === "waiting" ||
                            account.login?.status === "open"
                          }
                          onClick={() => abrufen(account)}
                        >
                          {m.abrufen()}
                        </Button>
                        <Show when={rezept(account)?.kind === "browser"}>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={account.login?.status === "open"}
                            onClick={handle(() => api.startLogin(account.id))}
                          >
                            {m.anmelden()}
                          </Button>
                        </Show>
                        <Button size="sm" variant="outline" onClick={() => setDetails(account)}>
                          {m.protokoll()}
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setFormular({ account })}>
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
        <For each={accounts().filter((a) => a.lastRun?.status === "waiting" && a.lastRun.prompt)}>
          {(account) => (
            <CodeDialog
              account={account}
              onFertig={() => {
                refresh(accounts);
              }}
            />
          )}
        </For>
        <Show when={formular()}>
          {(f) => (
            <KontoFormular
              recipes={recipes().data}
              account={f().account}
              onFertig={() => {
                setFormular(null);
                refresh(accounts);
              }}
            />
          )}
        </Show>
      </Loading>
      <Show when={details()}>
        {(account) => <Protokoll account={account()} onSchliessen={() => setDetails(null)} />}
      </Show>
    </Abschnitt>
  );
};
