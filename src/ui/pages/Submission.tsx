/**
 * Details eines eigenen Rezepts › Testen und einreichen: Testlauf aus der Oberfläche, dann die Prüfung vor dem
 * Einreichen (README, bestandener Testlauf des aktuellen Stands, Funde persönlicher Daten) und der Pull Request über
 * die Anmeldung bei GitHub mit einem Code. Einreichen geht nur hier, nie über MCP oder ein API-Token.
 */
import { Check, ExternalLink, FlaskConical, GitPullRequest, X } from "lucide";
import { createMemo, createSignal, For, Loading, onCleanup, refresh, Show } from "solid-js";
import { api, formatDate, type RecipeTest } from "../api.ts";
import { Button } from "../components/button.tsx";
import { Icon } from "../components/icon.tsx";
import { m } from "../paraglide/messages.js";
import { createAction, ErrorMessage } from "./Shared.tsx";

const CheckItem = (props: { ok: boolean; text: string }) => (
  <li class="flex items-start gap-2">
    <Icon
      icon={props.ok ? Check : X}
      size={16}
      class={props.ok ? "mt-0.5 shrink-0 text-success" : "mt-0.5 shrink-0 text-danger"}
    />
    <span>{props.text}</span>
  </li>
);

export const Submission = (props: { id: string }) => {
  const state = createMemo(() => api.submission(props.id));
  const [reviewed, setReviewed] = createSignal(false);
  const start = createAction();
  // Solange GitHub auf die Bestätigung wartet oder eingereicht wird: alle zwei Sekunden den Stand holen
  const timer = setInterval(() => {
    const e = state().einreichung;
    if (e?.status === "code" || e?.status === "laeuft") refresh(state);
  }, 2000);
  onCleanup(() => clearInterval(timer));
  const retry = () =>
    void start.run(async () => {
      await api.startSubmission(props.id, reviewed());
      refresh(state);
    });

  return (
    <section class="flex flex-col gap-4 rounded-lg border border-border p-4">
      <h3 class="font-semibold">{m.einreichen_titel()}</h3>
      <TestRun id={props.id} onTested={() => refresh(state)} />
      <Loading>
        <ul class="flex flex-col gap-1.5">
          <CheckItem
            ok={state().readme}
            text={state().readme ? m.einreichen_readme_da() : m.einreichen_readme_fehlt()}
          />
          <CheckItem
            ok={state().testlauf !== null}
            text={
              state().testlauf
                ? m.einreichen_test_da({
                    datum: formatDate(state().testlauf!.am),
                    gefunden: state().testlauf!.gefunden,
                    proben: state().testlauf!.proben,
                  })
                : m.einreichen_test_fehlt()
            }
          />
          <CheckItem
            ok={state().funde.length === 0}
            text={state().funde.length === 0 ? m.einreichen_keine_funde() : m.einreichen_funde()}
          />
        </ul>
        <Show when={state().funde.length > 0}>
          <ul class="flex flex-col gap-1 rounded-md bg-warning-surface px-3 py-2 text-meta text-warning">
            <For each={state().funde}>
              {(f) => (
                <li translate="no">
                  {f.datei}:{f.zeile} · {f.art} · {f.text}
                </li>
              )}
            </For>
          </ul>
          <label class="flex items-start gap-2">
            <input
              type="checkbox"
              class="mt-0.5 size-4 accent-primary"
              checked={reviewed()}
              onChange={(e) => setReviewed(e.currentTarget.checked)}
            />
            <span>{m.einreichen_funde_geprueft()}</span>
          </label>
        </Show>
        <ErrorMessage text={start.error()} />
        <Show
          when={state().einreichung}
          fallback={
            <div class="flex flex-col items-start gap-2">
              <p class="text-meta text-muted-foreground">
                {m.einreichen_hinweis({ titel: state().titel })}
              </p>
              <Button
                disabled={
                  start.running() ||
                  !state().readme ||
                  !state().testlauf ||
                  (state().funde.length > 0 && !reviewed())
                }
                onClick={retry}
              >
                <Icon icon={GitPullRequest} />
                {m.einreichen_starten()}
              </Button>
            </div>
          }
        >
          {(e) => <SubmissionStatus e={e() as FlatSubmission} onRetry={retry} />}
        </Show>
      </Loading>
    </section>
  );
};

/** Stand der Einreichung, flach: je nach status sind die übrigen Felder gesetzt */
type FlatSubmission = {
  status: "code" | "laeuft" | "fertig" | "fehler";
  code?: string;
  adresse?: string;
  schritt?: string;
  pr?: string;
  meldung?: string;
};

const SubmissionStatus = (props: { e: FlatSubmission; onRetry: () => void }) => (
  <div class="flex flex-col items-start gap-2" role="status">
    <Show when={props.e.status === "code"}>
      <p>{m.einreichen_code()}</p>
      <code
        class="rounded-md bg-muted px-3 py-2 font-mono text-titel tracking-widest"
        translate="no"
      >
        {props.e.code}
      </code>
      <a
        href={props.e.adresse}
        target="_blank"
        rel="noopener"
        class="inline-flex items-center gap-1.5 underline underline-offset-4"
      >
        {props.e.adresse}
        <Icon icon={ExternalLink} size={14} />
      </a>
    </Show>
    <Show when={props.e.status === "laeuft"}>
      <p>{m.einreichen_laeuft({ schritt: props.e.schritt ?? "" })}</p>
    </Show>
    <Show when={props.e.status === "fertig"}>
      <p class="text-success">{m.einreichen_fertig()}</p>
      <a href={props.e.pr} target="_blank" rel="noopener" class="underline underline-offset-4">
        {props.e.pr}
      </a>
    </Show>
    <Show when={props.e.status === "fehler"}>
      <p class="text-danger">{props.e.meldung}</p>
      <Button variant="outline" onClick={props.onRetry}>
        {m.einreichen_nochmal()}
      </Button>
    </Show>
  </div>
);

const TestRun = (props: { id: string; onTested: () => void }) => {
  const [test, setTest] = createSignal<RecipeTest | null>(null);
  const testAction = createAction();
  return (
    <div class="flex flex-col items-start gap-2">
      <Button
        variant="outline"
        disabled={testAction.running()}
        onClick={() =>
          void testAction.run(async () => {
            setTest(await api.testRecipe(props.id));
            props.onTested();
          })
        }
      >
        <Icon icon={FlaskConical} />
        {testAction.running() ? m.einreichen_testet() : m.einreichen_testen()}
      </Button>
      <ErrorMessage text={testAction.error()} />
      <Show when={test()}>
        {(t) => (
          <div class="flex flex-col gap-1 text-meta">
            <p
              class={t().status === "ok" && t().proben.length > 0 ? "text-success" : "text-danger"}
            >
              {t().hinweis}
            </p>
            <For each={t().fehler}>{(f) => <p class="text-danger">{f}</p>}</For>
          </div>
        )}
      </Show>
    </div>
  );
};
