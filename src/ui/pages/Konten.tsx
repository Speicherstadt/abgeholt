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
import { type Account, api, datum, type Recipe, type Run, zeit } from "../api.ts";
import { Button } from "../components/button.tsx";
import { Dialog } from "../components/dialog.tsx";
import { Input } from "../components/input.tsx";
import { Select } from "../components/select.tsx";
import { Table, Tbody, Td, Th, Thead, Tr } from "../components/table.tsx";
import { Abschnitt, Fehler, Leer, meldung, RunBadge } from "./Teile.tsx";

const CDP_VORGABE = "http://127.0.0.1:9223";

export const Konten = () => {
  const recipes = createMemo(() => api.recipes());
  const accounts = createMemo(() => api.accounts());
  const [fehler, setFehler] = createSignal<string | null>(null);
  const [formular, setFormular] = createSignal<{ account: Account | null } | null>(null);
  const [details, setDetails] = createSignal<Account | null>(null);

  // Solange ein Abruf läuft, den Stand nachfragen
  let laufend = false;
  createEffect(
    () => accounts(),
    (list) => {
      laufend = list.some((a) => a.lastRun?.status === "running");
    },
  );
  onSettled(() => {
    const timer = setInterval(() => {
      if (laufend) refresh(accounts);
    }, 1000);
    return () => clearInterval(timer);
  });

  const abrufen = async (account: Account) => {
    setFehler(null);
    try {
      await api.startRun(account.id);
      laufend = true;
      refresh(accounts);
    } catch (error) {
      setFehler(meldung(error));
    }
  };

  return (
    <Abschnitt
      titel="Konten"
      aktion={<Button onClick={() => setFormular({ account: null })}>Konto anlegen</Button>}
    >
      <Fehler text={fehler()} />
      <Loading fallback={<p class="text-muted-foreground">Lädt …</p>}>
        <Show
          when={accounts().length > 0}
          fallback={
            <Leer>
              Noch kein Konto. Ein Konto verbindet ein Rezept mit deinem Zugang: dem Browserprofil
              oder einem API-Token.
            </Leer>
          }
        >
          <Table beschriftung="Konten">
            <Thead>
              <Tr>
                <Th>Name</Th>
                <Th>Rezept</Th>
                <Th>Letzter Abruf</Th>
                <Th>Ergebnis</Th>
                <Th class="text-end">Aktionen</Th>
              </Tr>
            </Thead>
            <Tbody>
              <For each={accounts()}>
                {(account) => (
                  <Tr>
                    <Td class="font-medium">{account.name}</Td>
                    <Td>
                      {recipes().data.find((r) => r.id === account.recipeId)?.name ??
                        account.recipeId}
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
                          disabled={account.lastRun?.status === "running"}
                          onClick={() => abrufen(account)}
                        >
                          Abrufen
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => setDetails(account)}>
                          Protokoll
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setFormular({ account })}>
                          Bearbeiten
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

const RunSummary = (props: { run: Run }) => (
  <span class="text-muted-foreground">
    <Show
      when={props.run.status === "failed" && props.run.errors[0]}
      fallback={
        props.run.status === "login_required"
          ? "Bitte im Browserprofil anmelden"
          : props.run.status === "running"
            ? "…"
            : `${props.run.downloaded} neu, ${props.run.skipped} übersprungen`
      }
    >
      {(e) => (
        <span class="text-danger">
          Schritt „{e().step}“: {e().message}
        </span>
      )}
    </Show>
  </span>
);

const KontoFormular = (props: {
  recipes: Recipe[];
  account: Account | null;
  onFertig: () => void;
}) => {
  const [recipeId, setRecipeId] = createSignal(
    props.account?.recipeId ?? props.recipes[0]?.id ?? "",
  );
  const recipe = () => props.recipes.find((r) => r.id === recipeId());
  const [fehler, setFehler] = createSignal<string | null>(null);
  const [offen, setOffen] = createSignal(true);

  const speichern = async (event: SubmitEvent) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    const secrets = Object.fromEntries(
      (recipe()?.secrets ?? []).map((s) => [s.name, String(form.get(`secret:${s.name}`) ?? "")]),
    );
    const cdp = String(form.get("cdpEndpoint") ?? "").trim();
    try {
      if (props.account) {
        await api.updateAccount(props.account.id, {
          name: String(form.get("name")),
          ...(recipe()?.kind === "browser" ? { cdpEndpoint: cdp || null } : {}),
          secrets,
        });
      } else {
        await api.createAccount({
          recipeId: recipeId(),
          name: String(form.get("name")),
          ...(recipe()?.kind === "browser" ? { cdpEndpoint: cdp || null } : {}),
          secrets,
        });
      }
      setOffen(false);
      props.onFertig();
    } catch (error) {
      setFehler(meldung(error));
    }
  };

  const loeschen = async () => {
    if (!props.account || !confirm(`Konto „${props.account.name}“ löschen?`)) return;
    try {
      await api.deleteAccount(props.account.id);
      setOffen(false);
      props.onFertig();
    } catch (error) {
      setFehler(meldung(error));
    }
  };

  return (
    <Dialog
      offen={offen()}
      titel={props.account ? "Konto bearbeiten" : "Konto anlegen"}
      onSchliessen={props.onFertig}
      aktionen={
        <>
          <Show when={props.account}>
            <Button variant="ghost" class="me-auto text-danger" onClick={loeschen}>
              Löschen
            </Button>
          </Show>
          <Button variant="outline" onClick={props.onFertig}>
            Abbrechen
          </Button>
          <Button type="submit" form="konto-formular">
            Speichern
          </Button>
        </>
      }
    >
      <form id="konto-formular" class="flex flex-col gap-4" onSubmit={speichern}>
        <Fehler text={fehler()} />
        <Select
          label="Rezept"
          name="recipeId"
          disabled={Boolean(props.account)}
          onChange={(e) => setRecipeId(e.currentTarget.value)}
        >
          <For each={props.recipes}>
            {(r) => (
              <option value={r.id} selected={r.id === recipeId()}>
                {r.name} ({r.kind === "api" ? "API" : "Browser"})
              </option>
            )}
          </For>
        </Select>
        <Input
          label="Name"
          name="name"
          required
          value={props.account?.name ?? recipe()?.name ?? ""}
        />
        <Show when={recipe()?.kind === "browser"}>
          <Input
            label="Browserprofil (CDP-Endpunkt)"
            name="cdpEndpoint"
            value={props.account?.cdpEndpoint ?? CDP_VORGABE}
            hinweis="Der Browser mit deinem Profil, gestartet mit --remote-debugging-port. Anmelden musst du dich dort selbst."
          />
        </Show>
        <For each={recipe()?.secrets ?? []}>
          {(s) => (
            <Input
              label={s.label}
              name={`secret:${s.name}`}
              type="password"
              autocomplete="off"
              required={!props.account}
              hinweis={
                props.account?.secretNames.includes(s.name)
                  ? "Gespeichert. Leer lassen, um es zu behalten."
                  : undefined
              }
            />
          )}
        </For>
        <Show when={recipe()?.readme}>
          {(readme) => (
            <details class="text-muted-foreground">
              <summary class="cursor-pointer">Voraussetzungen</summary>
              <pre class="mt-2 whitespace-pre-wrap font-sans">{readme()}</pre>
            </details>
          )}
        </Show>
      </form>
    </Dialog>
  );
};

const Protokoll = (props: { account: Account; onSchliessen: () => void }) => {
  const runs = createMemo(() => api.runs(props.account.id));
  return (
    <Dialog offen titel={`Abrufe: ${props.account.name}`} onSchliessen={props.onSchliessen}>
      <Loading fallback={<p class="text-muted-foreground">Lädt …</p>}>
        <Show when={runs().length > 0} fallback={<Leer>Noch kein Abruf.</Leer>}>
          <ol class="flex flex-col gap-3">
            <For each={runs()}>
              {(run) => (
                <li class="flex flex-col gap-1 rounded-md border border-border p-3">
                  <div class="flex flex-wrap items-center gap-2">
                    <RunBadge status={run.status} />
                    <span>{zeit(run.startedAt)}</span>
                    <span class="text-muted-foreground">
                      {run.recipeId} {run.recipeVersion} · ab {datum(run.since)}
                    </span>
                  </div>
                  <RunSummary run={run} />
                  <For each={run.errors}>
                    {(e) => (
                      <p class="text-danger">
                        {e.invoiceId ? `${e.invoiceId}: ` : ""}Schritt „{e.step}“ – {e.message}
                      </p>
                    )}
                  </For>
                  <Show when={run.log.length > 0}>
                    <details>
                      <summary class="cursor-pointer text-muted-foreground">Protokoll</summary>
                      <pre class="mt-1 whitespace-pre-wrap font-mono text-[12px]">
                        {run.log.join("\n")}
                      </pre>
                    </details>
                  </Show>
                </li>
              )}
            </For>
          </ol>
        </Show>
      </Loading>
    </Dialog>
  );
};
