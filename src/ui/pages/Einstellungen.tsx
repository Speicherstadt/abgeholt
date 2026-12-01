import { createMemo, createSignal, For, Loading, refresh, Show } from "solid-js";
import { api, type MailSettings } from "../api.ts";
import { Button } from "../components/button.tsx";
import { Input } from "../components/input.tsx";
import { Select } from "../components/select.tsx";
import { m } from "../paraglide/messages.js";
import { Abschnitt, Fehler, meldung } from "./Teile.tsx";

const anbieterNamen: Record<string, string> = {
  gmail: "Gmail",
  gmx: "GMX",
  webde: "web.de",
  posteo: "Posteo",
  mailboxorg: "mailbox.org",
};

export const Einstellungen = () => {
  const mail = createMemo(() => api.mailSettings());
  return (
    <Abschnitt titel={m.postfach_titel()}>
      <p class="max-w-3xl text-muted-foreground">{m.postfach_intro()}</p>
      <Loading fallback={<p class="text-muted-foreground">{m.laedt()}</p>}>
        <PostfachFormular
          gespeichert={mail().data}
          presets={mail().presets}
          onGeaendert={() => refresh(mail)}
        />
      </Loading>
    </Abschnitt>
  );
};

const PostfachFormular = (props: {
  gespeichert: MailSettings | null;
  presets: Record<string, { host: string; port: number }>;
  onGeaendert: () => void;
}) => {
  const [host, setHost] = createSignal(props.gespeichert?.host ?? "");
  const [port, setPort] = createSignal(String(props.gespeichert?.port ?? 993));
  const [fehler, setFehler] = createSignal<string | null>(null);
  const [hinweis, setHinweis] = createSignal<string | null>(null);
  const anbieter = () =>
    Object.entries(props.presets).find(([, p]) => p.host === host())?.[0] ?? "";

  const handle = (fn: () => Promise<string | null>) => async () => {
    setFehler(null);
    setHinweis(null);
    try {
      setHinweis(await fn());
      props.onGeaendert();
    } catch (error) {
      setFehler(meldung(error));
    }
  };

  const speichern = (event: SubmitEvent) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    return handle(async () => {
      await api.saveMailSettings({
        host: host(),
        port: Number(port()),
        user: String(form.get("user") ?? ""),
        password: String(form.get("password") ?? ""),
        folder: String(form.get("folder") ?? ""),
      });
      return m.postfach_gespeichert();
    })();
  };

  return (
    <form class="flex max-w-xl flex-col gap-4" onSubmit={speichern}>
      <Fehler text={fehler()} />
      <Show when={hinweis()}>
        <p role="status" class="text-success">
          {hinweis()}
        </p>
      </Show>
      <Show when={!props.gespeichert}>
        <p class="text-muted-foreground">{m.postfach_keins()}</p>
      </Show>
      <Select
        label={m.postfach_anbieter()}
        onChange={(e) => {
          const preset = props.presets[e.currentTarget.value];
          if (preset) {
            setHost(preset.host);
            setPort(String(preset.port));
          }
        }}
      >
        <option value="" selected={anbieter() === ""}>
          {m.postfach_eigener()}
        </option>
        <For each={Object.keys(props.presets)}>
          {(key) => (
            <option value={key} selected={anbieter() === key}>
              {anbieterNamen[key] ?? key}
            </option>
          )}
        </For>
      </Select>
      <div class="grid grid-cols-[1fr_7rem] gap-3">
        <Input
          label={m.postfach_server()}
          required
          value={host()}
          onInput={(e) => setHost(e.currentTarget.value)}
        />
        <Input
          label={m.postfach_port()}
          required
          inputmode="numeric"
          value={port()}
          onInput={(e) => setPort(e.currentTarget.value)}
        />
      </div>
      <p class="-mt-2 text-[12px] text-muted-foreground">{m.postfach_port_hinweis()}</p>
      <Input
        label={m.postfach_benutzer()}
        name="user"
        required
        autocomplete="off"
        value={props.gespeichert?.user ?? ""}
      />
      <Input
        label={m.postfach_passwort()}
        name="password"
        type="password"
        autocomplete="new-password"
        required={!props.gespeichert?.hasPassword}
        hinweis={props.gespeichert?.hasPassword ? m.gespeichert() : m.postfach_passwort_hinweis()}
      />
      <Input
        label={m.postfach_ordner()}
        name="folder"
        value={props.gespeichert?.folder ?? "INBOX"}
      />
      <div class="flex flex-wrap gap-2">
        <Button type="submit">{m.speichern()}</Button>
        <Show when={props.gespeichert}>
          <Button
            variant="outline"
            onClick={handle(async () => {
              const { messages } = await api.testMail();
              return m.postfach_ok({ anzahl: messages });
            })}
          >
            {m.postfach_testen()}
          </Button>
          <Button
            variant="ghost"
            class="text-danger"
            onClick={handle(async () => {
              await api.deleteMailSettings();
              return null;
            })}
          >
            {m.postfach_entfernen()}
          </Button>
        </Show>
      </div>
    </form>
  );
};
