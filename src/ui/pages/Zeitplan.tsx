/** Einstellungen › Automatisch abrufen: täglich zur Uhrzeit alle Konten, nachgeholt, wenn der Rechner aus war. */
import { createMemo, createSignal, Loading, refresh, Show } from "solid-js";
import { api, type Schedule, zeit } from "../api.ts";
import { Button } from "../components/button.tsx";
import { Input } from "../components/input.tsx";
import { m } from "../paraglide/messages.js";
import { aktion, Fehler, Laedt, Meldung } from "./Teile.tsx";

export const Zeitplan = () => {
  const plan = createMemo(() => api.schedule());
  return (
    <Loading fallback={<Laedt />}>
      <ZeitplanFormular plan={plan()} onGespeichert={() => refresh(plan)} />
    </Loading>
  );
};

const ZeitplanFormular = (props: { plan: Schedule; onGespeichert: () => void }) => {
  const [aktiv, setAktiv] = createSignal(props.plan.aktiv);
  const [uhrzeit, setUhrzeit] = createSignal(props.plan.uhrzeit);
  const [hinweis, setHinweis] = createSignal<string | null>(null);
  const speichern = aktion();
  const absenden = async (event: SubmitEvent) => {
    event.preventDefault();
    setHinweis(null);
    if (await speichern.ausfuehren(() => api.saveSchedule(aktiv(), uhrzeit()))) {
      setHinweis(m.postfach_gespeichert());
      props.onGespeichert();
    }
  };
  return (
    <form class="flex flex-col gap-4" onSubmit={absenden}>
      <Fehler text={speichern.fehler()} />
      <Meldung text={hinweis()} />
      <label class="flex min-h-9 items-center gap-3">
        <input
          type="checkbox"
          class="size-4 accent-primary"
          checked={aktiv()}
          onChange={(e) => setAktiv(e.currentTarget.checked)}
        />
        <span class="font-medium">{m.zeitplan_an()}</span>
      </label>
      <Input
        label={m.zeitplan_uhrzeit()}
        type="time"
        required
        class="max-w-40"
        value={uhrzeit()}
        disabled={!aktiv()}
        onInput={(e) => setUhrzeit(e.currentTarget.value)}
      />
      <Show when={props.plan.zuletzt}>
        {(z) => (
          <p class="text-meta text-muted-foreground">{m.zeitplan_zuletzt({ zeit: zeit(z()) })}</p>
        )}
      </Show>
      <div>
        <Button type="submit" disabled={speichern.laeuft()}>
          {m.speichern()}
        </Button>
      </div>
    </form>
  );
};
