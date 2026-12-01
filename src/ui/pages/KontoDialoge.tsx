/** Ergebnis, Protokoll, Anmeldung und Code-Abfrage eines Kontos. */
import { createMemo, For, Loading, Show } from "solid-js";
import { type Account, api, datum, type Run, zeit } from "../api.ts";
import { Badge } from "../components/badge.tsx";
import { Button } from "../components/button.tsx";
import { Dialog } from "../components/dialog.tsx";
import { Input } from "../components/input.tsx";
import { m } from "../paraglide/messages.js";
import { aktion, Fehler, Laedt, Leer, RunBadge } from "./Teile.tsx";

/** Ergebnis eines Abrufs in einem Satz; ein Fehler nennt den Schritt */
export const RunSummary = (props: { run: Run }) => (
  <Show
    when={props.run.status === "failed" && props.run.errors[0]}
    fallback={
      <span class="text-muted-foreground">
        {props.run.status === "login_required"
          ? m.ergebnis_anmelden()
          : props.run.status === "running"
            ? m.ergebnis_laeuft()
            : props.run.status === "waiting"
              ? m.ergebnis_wartet()
              : m.ergebnis_zahlen({ neu: props.run.downloaded, uebersprungen: props.run.skipped })}
      </span>
    }
  >
    {(e) => (
      <span class="text-danger">
        {m.fehler_schritt({ schritt: e().step, meldung: e().message })}
      </span>
    )}
  </Show>
);

const Lauf = (props: { run: Run }) => (
  <li class="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
    <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
      <RunBadge status={props.run.status} />
      <span class="font-medium tabular-nums">{zeit(props.run.startedAt)}</span>
      <span class="text-meta text-muted-foreground">
        <span translate="no">v{props.run.recipeVersion}</span> ·{" "}
        {m.abruf_ab({ datum: datum(props.run.since) })}
      </span>
    </div>
    <RunSummary run={props.run} />
    <For each={props.run.errors.slice(props.run.status === "failed" ? 1 : 0)}>
      {(e) => (
        <p class="text-danger">
          <Show when={e.invoiceId}>
            <span class="font-mono" translate="no">
              {e.invoiceId}
            </span>
            {": "}
          </Show>
          {m.fehler_schritt({ schritt: e.step, meldung: e.message })}
        </p>
      )}
    </For>
    <Show when={props.run.log.length > 0}>
      <details>
        <summary class="cursor-pointer text-meta text-muted-foreground hover:text-foreground">
          {m.protokoll_zeilen({ anzahl: props.run.log.length })}
        </summary>
        <pre class="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted p-3 font-mono text-meta">
          {props.run.log.join("\n")}
        </pre>
      </details>
    </Show>
  </li>
);

export const Protokoll = (props: { account: Account; onSchliessen: () => void }) => {
  const runs = createMemo(() => api.runs(props.account.id));
  return (
    <Dialog
      offen
      breite="breit"
      titel={m.protokoll_titel({ name: props.account.name })}
      onSchliessen={props.onSchliessen}
      aktionen={
        <Button variant="outline" onClick={props.onSchliessen}>
          {m.schliessen()}
        </Button>
      }
    >
      <Loading fallback={<Laedt />}>
        <Show when={runs().length > 0} fallback={<Leer>{m.abrufe_leer()}</Leer>}>
          <ol class="flex flex-col divide-y divide-border">
            <For each={runs()}>{(run) => <Lauf run={run} />}</For>
          </ol>
        </Show>
      </Loading>
    </Dialog>
  );
};

/** Stand der Anmeldung: API-Token, Sitzung vom …, nicht angemeldet oder Fenster offen */
export const Anmeldung = (props: { account: Account; browser: boolean }) => (
  <Show
    when={props.browser}
    fallback={<span class="text-muted-foreground">{m.anmeldung_api()}</span>}
  >
    <Show
      when={props.account.login?.status !== "open"}
      fallback={<Badge ton="warning">{m.fenster_offen()}</Badge>}
    >
      <span class="flex min-w-0 flex-col">
        <Show
          when={props.account.sessionSavedAt}
          fallback={<span class="text-muted-foreground">{m.nicht_angemeldet()}</span>}
        >
          {(seit) => <span>{m.sitzung_vom({ zeit: zeit(seit()) })}</span>}
        </Show>
        <Show when={props.account.login?.message}>
          {(text) => <span class="text-meta text-danger">{text()}</span>}
        </Show>
      </span>
    </Show>
  </Show>
);

/**
 * Fragt einen Code ab, den der Abruf braucht. Der Dialog gehört zu genau einer Frage (Prompt-ID): Das Nachfragen
 * im Hintergrund baut ihn nicht neu, eine Eingabe bleibt stehen. „Später“ schließt ihn; „Code eingeben“ in der
 * Zeile des Kontos öffnet ihn wieder.
 */
export const CodeDialog = (props: {
  name: string;
  runId: string;
  promptId: string;
  label: string | null;
  onSpaeter: () => void;
  onFertig: () => void;
}) => {
  const senden = aktion();
  const absenden = async (event: SubmitEvent) => {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget as HTMLFormElement).get("code") ?? "");
    if (await senden.ausfuehren(() => api.answer(props.runId, props.promptId, code.trim())))
      props.onFertig();
  };
  return (
    <Dialog
      offen
      titel={m.eingabe_noetig({ name: props.name })}
      onSchliessen={props.onSpaeter}
      aktionen={
        <>
          <Button variant="outline" onClick={props.onSpaeter}>
            {m.spaeter()}
          </Button>
          <Button type="submit" form="code-formular" disabled={senden.laeuft()}>
            {m.senden()}
          </Button>
        </>
      }
    >
      <form id="code-formular" class="flex flex-col gap-3" onSubmit={absenden}>
        <Fehler text={senden.fehler()} />
        <Input
          label={props.label ?? m.feld_code()}
          name="code"
          required
          autocomplete="one-time-code"
          inputmode="numeric"
          spellcheck={false}
          autocapitalize="off"
        />
        <p class="text-muted-foreground">{m.eingabe_wartet()}</p>
      </form>
    </Dialog>
  );
};
