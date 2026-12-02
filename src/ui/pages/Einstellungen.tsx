import type { JSX } from "@solidjs/web";
import { createMemo, createSignal, For, Loading, refresh, Show } from "solid-js";
import { api, type MailSettings } from "../api.ts";
import { Button } from "../components/button.tsx";
import { Input } from "../components/input.tsx";
import { Select } from "../components/select.tsx";
import { Themawahl } from "../darstellung.tsx";
import { m } from "../paraglide/messages.js";
import { Sprachwahl } from "../sprache.tsx";
import { Fensterwahl } from "./Fensterwahl.tsx";
import { aktion, Bestaetigung, Fehler, Kopf, Laedt, Meldung } from "./Teile.tsx";
import { Zeitplan } from "./Zeitplan.tsx";
import { Zugang } from "./Zugang.tsx";

// i18n-ignore: Namen der Anbieter
const anbieterNamen: Record<string, string> = {
  gmail: "Gmail",
  gmx: "GMX",
  webde: "web.de",
  posteo: "Posteo",
  mailboxorg: "mailbox.org",
};

const Bereich = (props: { titel: string; text: string; children: JSX.Element }) => (
  <section class="grid gap-x-10 gap-y-4 border-t border-border pt-6 first:border-0 first:pt-0 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
    <div class="flex flex-col gap-1">
      <h2 class="font-semibold text-titel">{props.titel}</h2>
      <p class="text-muted-foreground">{props.text}</p>
    </div>
    <div class="min-w-0 max-w-xl">{props.children}</div>
  </section>
);

export const Einstellungen = () => {
  const mail = createMemo(() => api.mailSettings());
  return (
    <>
      <Kopf titel={m.tab_einstellungen()} />
      <div class="flex flex-col gap-6">
        <Bereich titel={m.zeitplan_titel()} text={m.zeitplan_intro()}>
          <Zeitplan />
        </Bereich>
        <Bereich titel={m.postfach_titel()} text={m.postfach_intro()}>
          <Loading fallback={<Laedt />}>
            <PostfachFormular
              gespeichert={mail().data}
              presets={mail().presets}
              onGeaendert={() => refresh(mail)}
            />
          </Loading>
        </Bereich>
        <Bereich titel={m.zugang_titel()} text={m.zugang_intro()}>
          <Zugang />
        </Bereich>
        <Bereich titel={m.darstellung_titel()} text={m.darstellung_intro()}>
          <div class="flex max-w-xs flex-col gap-3">
            <Themawahl />
            <Sprachwahl />
            <Fensterwahl />
            <p class="text-meta text-muted-foreground tabular-nums" translate="no">
              {m.version({ version: __APP_VERSION__ })}
            </p>
          </div>
        </Bereich>
      </div>
    </>
  );
};

const PostfachFormular = (props: {
  gespeichert: MailSettings | null;
  presets: Record<string, { host: string; port: number }>;
  onGeaendert: () => void;
}) => {
  const [host, setHost] = createSignal(props.gespeichert?.host ?? "");
  const [port, setPort] = createSignal(String(props.gespeichert?.port ?? 993));
  const [hinweis, setHinweis] = createSignal<string | null>(null);
  const [entfernenFragen, setEntfernenFragen] = createSignal(false);
  const speichern = aktion();
  const testen = aktion();

  const absenden = async (event: SubmitEvent) => {
    event.preventDefault();
    setHinweis(null);
    const form = new FormData(event.currentTarget as HTMLFormElement);
    const ok = await speichern.ausfuehren(() =>
      api.saveMailSettings({
        host: host().trim(),
        port: Number(port()),
        user: String(form.get("user") ?? "").trim(),
        password: String(form.get("password") ?? ""),
        folder: String(form.get("folder") ?? "").trim(),
      }),
    );
    if (ok) {
      setHinweis(m.postfach_gespeichert());
      props.onGeaendert();
    }
  };

  const verbindungTesten = async () => {
    setHinweis(null);
    await testen.ausfuehren(async () => {
      const { messages } = await api.testMail();
      setHinweis(m.postfach_ok({ anzahl: messages }));
    });
  };

  return (
    <form class="flex flex-col gap-4" onSubmit={absenden}>
      <Fehler text={speichern.fehler() ?? testen.fehler()} />
      <Meldung text={hinweis()} />
      <Show when={!props.gespeichert}>
        <p class="text-muted-foreground">{m.postfach_keins()}</p>
      </Show>
      <ServerFelder
        presets={props.presets}
        host={host()}
        port={port()}
        onHost={setHost}
        onPort={setPort}
      />
      <Input
        label={m.postfach_benutzer()}
        name="user"
        required
        autocomplete="off"
        spellcheck={false}
        autocapitalize="off"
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
        spellcheck={false}
        autocapitalize="off"
        value={props.gespeichert?.folder ?? "INBOX"}
      />
      <div class="flex flex-wrap gap-2 pt-1">
        <Button type="submit" disabled={speichern.laeuft()}>
          {m.speichern()}
        </Button>
        <Show when={props.gespeichert}>
          <Button variant="outline" disabled={testen.laeuft()} onClick={verbindungTesten}>
            {testen.laeuft() ? m.postfach_testet() : m.postfach_testen()}
          </Button>
          <Button
            variant="ghost"
            class="text-danger sm:ms-auto"
            onClick={() => setEntfernenFragen(true)}
          >
            {m.postfach_entfernen()}
          </Button>
        </Show>
      </div>
      <Show when={entfernenFragen()}>
        <Bestaetigung
          titel={m.postfach_entfernen()}
          text={m.postfach_entfernen_frage()}
          knopf={m.entfernen()}
          onNein={() => setEntfernenFragen(false)}
          onJa={async () => {
            await api.deleteMailSettings();
            setEntfernenFragen(false);
            setHinweis(null);
            props.onGeaendert();
          }}
        />
      </Show>
    </form>
  );
};

/** Anbieter-Vorlage, Server und Port; eine Vorlage füllt Server und Port aus */
const ServerFelder = (props: {
  presets: Record<string, { host: string; port: number }>;
  host: string;
  port: string;
  onHost: (host: string) => void;
  onPort: (port: string) => void;
}) => {
  const anbieter = () =>
    Object.entries(props.presets).find(([, p]) => p.host === props.host)?.[0] ?? "";
  return (
    <>
      <Select
        label={m.postfach_anbieter()}
        onChange={(e) => {
          const preset = props.presets[e.currentTarget.value];
          if (preset) {
            props.onHost(preset.host);
            props.onPort(String(preset.port));
          }
        }}
      >
        <option value="" selected={anbieter() === ""}>
          {m.postfach_eigener()}
        </option>
        <For each={Object.keys(props.presets)}>
          {(key) => (
            <option value={key} selected={anbieter() === key} translate="no">
              {anbieterNamen[key] ?? key}
            </option>
          )}
        </For>
      </Select>
      <div class="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
        <Input
          label={m.postfach_server()}
          required
          spellcheck={false}
          autocapitalize="off"
          value={props.host}
          onInput={(e) => props.onHost(e.currentTarget.value)}
        />
        <Input
          label={m.postfach_port()}
          required
          inputmode="numeric"
          value={props.port}
          onInput={(e) => props.onPort(e.currentTarget.value)}
        />
      </div>
      <p class="-mt-2 text-meta text-muted-foreground">{m.postfach_port_hinweis()}</p>
    </>
  );
};
