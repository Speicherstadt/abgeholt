/**
 * Details eines eigenen Rezepts › Testen und einreichen: Testlauf aus der Oberfläche, dann die Prüfung vor dem
 * Einreichen (README, bestandener Testlauf des aktuellen Stands, Funde persönlicher Daten) und der Pull Request über
 * die Anmeldung bei GitHub mit einem Code. Einreichen geht nur hier, nie über MCP oder ein API-Token.
 */
import { Check, ExternalLink, FlaskConical, GitPullRequest, X } from "lucide";
import { createMemo, createSignal, For, Loading, onCleanup, refresh, Show } from "solid-js";
import { api, datum, type RecipeTest } from "../api.ts";
import { Button } from "../components/button.tsx";
import { Icon } from "../components/icon.tsx";
import { m } from "../paraglide/messages.js";
import { aktion, Fehler } from "./Teile.tsx";

const Punkt = (props: { ok: boolean; text: string }) => (
  <li class="flex items-start gap-2">
    <Icon
      icon={props.ok ? Check : X}
      size={16}
      class={props.ok ? "mt-0.5 shrink-0 text-success" : "mt-0.5 shrink-0 text-danger"}
    />
    <span>{props.text}</span>
  </li>
);

export const Einreichen = (props: { id: string }) => {
  const stand = createMemo(() => api.submission(props.id));
  const [geprueft, setGeprueft] = createSignal(false);
  const starten = aktion();
  // Solange GitHub auf die Bestätigung wartet oder eingereicht wird: alle zwei Sekunden den Stand holen
  const takt = setInterval(() => {
    const e = stand().einreichung;
    if (e?.status === "code" || e?.status === "laeuft") refresh(stand);
  }, 2000);
  onCleanup(() => clearInterval(takt));
  const nochmal = () =>
    void starten.ausfuehren(async () => {
      await api.startSubmission(props.id, geprueft());
      refresh(stand);
    });

  return (
    <section class="flex flex-col gap-4 rounded-lg border border-border p-4">
      <h3 class="font-semibold">{m.einreichen_titel()}</h3>
      <Testen id={props.id} onBestanden={() => refresh(stand)} />
      <Loading>
        <ul class="flex flex-col gap-1.5">
          <Punkt
            ok={stand().readme}
            text={stand().readme ? m.einreichen_readme_da() : m.einreichen_readme_fehlt()}
          />
          <Punkt
            ok={stand().testlauf !== null}
            text={
              stand().testlauf
                ? m.einreichen_test_da({
                    datum: datum(stand().testlauf!.am),
                    gefunden: stand().testlauf!.gefunden,
                    proben: stand().testlauf!.proben,
                  })
                : m.einreichen_test_fehlt()
            }
          />
          <Punkt
            ok={stand().funde.length === 0}
            text={stand().funde.length === 0 ? m.einreichen_keine_funde() : m.einreichen_funde()}
          />
        </ul>
        <Show when={stand().funde.length > 0}>
          <ul class="flex flex-col gap-1 rounded-md bg-warning-surface px-3 py-2 text-meta text-warning">
            <For each={stand().funde}>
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
              checked={geprueft()}
              onChange={(e) => setGeprueft(e.currentTarget.checked)}
            />
            <span>{m.einreichen_funde_geprueft()}</span>
          </label>
        </Show>
        <Fehler text={starten.fehler()} />
        <Show
          when={stand().einreichung}
          fallback={
            <div class="flex flex-col items-start gap-2">
              <p class="text-meta text-muted-foreground">
                {m.einreichen_hinweis({ titel: stand().titel })}
              </p>
              <Button
                disabled={
                  starten.laeuft() ||
                  !stand().readme ||
                  !stand().testlauf ||
                  (stand().funde.length > 0 && !geprueft())
                }
                onClick={nochmal}
              >
                <Icon icon={GitPullRequest} />
                {m.einreichen_starten()}
              </Button>
            </div>
          }
        >
          {(e) => <Stand e={e() as Flach} onNochmal={nochmal} />}
        </Show>
      </Loading>
    </section>
  );
};

/** Stand der Einreichung, flach: je nach status sind die übrigen Felder gesetzt */
type Flach = {
  status: "code" | "laeuft" | "fertig" | "fehler";
  code?: string;
  adresse?: string;
  schritt?: string;
  pr?: string;
  meldung?: string;
};

const Stand = (props: { e: Flach; onNochmal: () => void }) => (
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
      <Button variant="outline" onClick={props.onNochmal}>
        {m.einreichen_nochmal()}
      </Button>
    </Show>
  </div>
);

const Testen = (props: { id: string; onBestanden: () => void }) => {
  const [test, setTest] = createSignal<RecipeTest | null>(null);
  const testen = aktion();
  return (
    <div class="flex flex-col items-start gap-2">
      <Button
        variant="outline"
        disabled={testen.laeuft()}
        onClick={() =>
          void testen.ausfuehren(async () => {
            setTest(await api.testRecipe(props.id));
            props.onBestanden();
          })
        }
      >
        <Icon icon={FlaskConical} />
        {testen.laeuft() ? m.einreichen_testet() : m.einreichen_testen()}
      </Button>
      <Fehler text={testen.fehler()} />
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
