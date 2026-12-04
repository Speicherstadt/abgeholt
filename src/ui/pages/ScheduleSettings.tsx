/** Einstellungen › Automatisch abrufen: täglich zur Uhrzeit alle Konten, nachgeholt, wenn der Rechner aus war. */
import { createMemo, createSignal, Loading, refresh, Show } from "solid-js";
import { api, formatDateTime, type Schedule } from "../api.ts";
import { Button } from "../components/button.tsx";
import { Input } from "../components/input.tsx";
import { m } from "../paraglide/messages.js";
import { createAction, ErrorMessage, LoadingText, StatusMessage } from "./Shared.tsx";

export const ScheduleSettings = () => {
  const plan = createMemo(() => api.schedule());
  return (
    <Loading fallback={<LoadingText />}>
      <ScheduleForm plan={plan()} onSaved={() => refresh(plan)} />
    </Loading>
  );
};

const ScheduleForm = (props: { plan: Schedule; onSaved: () => void }) => {
  const [enabled, setEnabled] = createSignal(props.plan.aktiv);
  const [time, setTime] = createSignal(props.plan.uhrzeit);
  const [notice, setNotice] = createSignal<string | null>(null);
  const save = createAction();
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    setNotice(null);
    if (await save.run(() => api.saveSchedule(enabled(), time()))) {
      setNotice(m.postfach_gespeichert());
      props.onSaved();
    }
  };
  return (
    <form class="flex flex-col gap-4" onSubmit={submit}>
      <ErrorMessage text={save.error()} />
      <StatusMessage text={notice()} />
      <label class="flex min-h-9 items-center gap-3">
        <input
          type="checkbox"
          class="size-4 accent-primary"
          checked={enabled()}
          onChange={(e) => setEnabled(e.currentTarget.checked)}
        />
        <span class="font-medium">{m.zeitplan_an()}</span>
      </label>
      <Input
        label={m.zeitplan_uhrzeit()}
        type="time"
        required
        class="max-w-40"
        value={time()}
        disabled={!enabled()}
        onInput={(e) => setTime(e.currentTarget.value)}
      />
      <Show when={props.plan.zuletzt}>
        {(last) => (
          <p class="text-meta text-muted-foreground">
            {m.zeitplan_zuletzt({ zeit: formatDateTime(last()) })}
          </p>
        )}
      </Show>
      <div>
        <Button type="submit" disabled={save.running()}>
          {m.speichern()}
        </Button>
      </div>
    </form>
  );
};
