/** Ergebnis, Protokoll, Anmeldung und Code-Abfrage eines Kontos. */
import { createMemo, createSignal, For, Loading, Show } from "solid-js";
import { type Account, api, datum, type Run, zeit } from "../api.ts";
import { Badge } from "../components/badge.tsx";
import { Button } from "../components/button.tsx";
import { Dialog } from "../components/dialog.tsx";
import { Input } from "../components/input.tsx";
import { m } from "../paraglide/messages.js";
import { Fehler, Leer, meldung, RunBadge } from "./Teile.tsx";

export const RunSummary = (props: { run: Run }) => (
  <span class="text-muted-foreground">
    <Show
      when={props.run.status === "failed" && props.run.errors[0]}
      fallback={
        props.run.status === "login_required"
          ? m.ergebnis_anmelden()
          : props.run.status === "running" || props.run.status === "waiting"
            ? "…"
            : m.ergebnis_zahlen({ neu: props.run.downloaded, uebersprungen: props.run.skipped })
      }
    >
      {(e) => (
        <span class="text-danger">
          {m.fehler_schritt({ schritt: e().step, meldung: e().message })}
        </span>
      )}
    </Show>
  </span>
);

export const Protokoll = (props: { account: Account; onSchliessen: () => void }) => {
  const runs = createMemo(() => api.runs(props.account.id));
  return (
    <Dialog
      offen
      titel={m.protokoll_titel({ name: props.account.name })}
      onSchliessen={props.onSchliessen}
    >
      <Loading fallback={<p class="text-muted-foreground">{m.laedt()}</p>}>
        <Show when={runs().length > 0} fallback={<Leer>{m.abrufe_leer()}</Leer>}>
          <ol class="flex flex-col gap-3">
            <For each={runs()}>
              {(run) => (
                <li class="flex flex-col gap-1 rounded-md border border-border p-3">
                  <div class="flex flex-wrap items-center gap-2">
                    <RunBadge status={run.status} />
                    <span>{zeit(run.startedAt)}</span>
                    <span class="text-muted-foreground">
                      {run.recipeId} {run.recipeVersion} · {m.abruf_ab({ datum: datum(run.since) })}
                    </span>
                  </div>
                  <RunSummary run={run} />
                  <For each={run.errors}>
                    {(e) => (
                      <p class="text-danger">
                        {e.invoiceId ? `${e.invoiceId}: ` : ""}
                        {m.fehler_schritt({ schritt: e.step, meldung: e.message })}
                      </p>
                    )}
                  </For>
                  <Show when={run.log.length > 0}>
                    <details>
                      <summary class="cursor-pointer text-muted-foreground">
                        {m.protokoll()}
                      </summary>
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

export const Anmeldung = (props: { account: Account; browser: boolean }) => (
  <Show
    when={props.browser}
    fallback={<span class="text-muted-foreground">{m.anmeldung_api()}</span>}
  >
    <Show
      when={props.account.login?.status !== "open"}
      fallback={<Badge ton="warning">{m.fenster_offen()}</Badge>}
    >
      <span class="flex flex-col">
        <Show
          when={props.account.sessionSavedAt}
          fallback={<span class="text-muted-foreground">{m.nicht_angemeldet()}</span>}
        >
          {(seit) => <span>{m.sitzung_vom({ zeit: zeit(seit()) })}</span>}
        </Show>
        <Show when={props.account.login?.message}>
          {(text) => <span class="text-[12px] text-danger">{text()}</span>}
        </Show>
      </span>
    </Show>
  </Show>
);

export const CodeDialog = (props: { account: Account; onFertig: () => void }) => {
  const [fehler, setFehler] = createSignal<string | null>(null);
  const senden = async (event: SubmitEvent) => {
    event.preventDefault();
    const run = props.account.lastRun!;
    const code = String(new FormData(event.currentTarget as HTMLFormElement).get("code") ?? "");
    try {
      await api.answer(run.id, run.prompt!.id, code);
      props.onFertig();
    } catch (error) {
      setFehler(meldung(error));
    }
  };
  return (
    <Dialog
      offen
      titel={m.eingabe_noetig({ name: props.account.name })}
      onSchliessen={() => {}}
      aktionen={
        <Button type="submit" form="code-formular">
          {m.senden()}
        </Button>
      }
    >
      <form id="code-formular" class="flex flex-col gap-3" onSubmit={senden}>
        <Fehler text={fehler()} />
        <Input
          label={props.account.lastRun?.prompt?.label ?? m.feld_code()}
          name="code"
          required
          autocomplete="one-time-code"
          inputmode="numeric"
        />
        <p class="text-muted-foreground">{m.eingabe_wartet()}</p>
      </form>
    </Dialog>
  );
};
