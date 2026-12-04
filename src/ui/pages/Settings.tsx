import type { JSX } from "@solidjs/web";
import { createMemo, createSignal, For, Loading, refresh, Show } from "solid-js";
import { api, type MailSettings } from "../api.ts";
import { Button } from "../components/button.tsx";
import { Input } from "../components/input.tsx";
import { Select } from "../components/select.tsx";
import { LanguagePicker } from "../language-picker.tsx";
import { goTo, part } from "../navigation.ts";
import { m } from "../paraglide/messages.js";
import { ThemePicker } from "../theme-picker.tsx";
import { Access } from "./Access.tsx";
import { ScheduleSettings } from "./ScheduleSettings.tsx";
import {
  ConfirmDialog,
  createAction,
  ErrorMessage,
  LoadingText,
  PageHeader,
  StatusMessage,
} from "./Shared.tsx";
import { WindowPicker } from "./WindowPicker.tsx";

// i18n-ignore: Namen der Anbieter
const PROVIDER_NAMES: Record<string, string> = {
  gmail: "Gmail",
  gmx: "GMX",
  webde: "web.de",
  posteo: "Posteo",
  mailboxorg: "mailbox.org",
};

const SettingsSection = (props: { title: string; text: string; children: JSX.Element }) => (
  <section class="grid gap-x-10 gap-y-4 border-t border-border pt-6 first:border-0 first:pt-0 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
    <div class="flex flex-col gap-1">
      <h2 class="font-semibold text-titel">{props.title}</h2>
      <p class="text-muted-foreground">{props.text}</p>
    </div>
    <div class="min-w-0 max-w-xl">{props.children}</div>
  </section>
);

type Tab = "abrufen" | "ki" | "ueber";

const TABS: { id: Tab; name: () => string }[] = [
  { id: "abrufen", name: m.einstellungen_abrufen },
  { id: "ki", name: m.einstellungen_ki },
  { id: "ueber", name: m.einstellungen_ueber },
];

// i18n-ignore: Adressen
const LINKS = [
  { name: m.ueber_doku, url: "https://speicherstadt.org/abgeholt/" },
  { name: m.ueber_quelltext, url: "https://github.com/Speicherstadt/abgeholt" },
  { name: m.ueber_lizenz, url: "https://github.com/Speicherstadt/abgeholt/blob/main/LICENSE" },
];

/** Einstellungen in Tabs; der Tab steht im Anker (#einstellungen/ki), damit Links und Zurück dorthin führen */
export const Settings = () => {
  const mail = createMemo(() => api.mailSettings());
  const activeTab = (): Tab => TABS.find((t) => t.id === part())?.id ?? "abrufen";
  const tabs: HTMLButtonElement[] = [];
  const switchTab = (index: number) => {
    const t = TABS[(index + TABS.length) % TABS.length]!;
    goTo("einstellungen", t.id);
    tabs[TABS.indexOf(t)]?.focus();
  };
  return (
    <>
      <PageHeader title={m.tab_einstellungen()} />
      <div
        role="tablist"
        aria-label={m.tab_einstellungen()}
        class="flex gap-1 overflow-x-auto border-b border-border"
      >
        <For each={TABS}>
          {(t, i) => (
            <button
              type="button"
              role="tab"
              id={`tab-${t.id}`}
              aria-controls={`tabinhalt-${t.id}`}
              aria-selected={activeTab() === t.id ? "true" : "false"}
              tabindex={activeTab() === t.id ? 0 : -1}
              ref={(el) => {
                tabs[i()] = el;
              }}
              onClick={() => goTo("einstellungen", t.id)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight") switchTab(i() + 1);
                else if (e.key === "ArrowLeft") switchTab(i() - 1);
                else return;
                e.preventDefault();
              }}
              class="-mb-px whitespace-nowrap border-b-2 px-3 py-2 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-foreground aria-selected:border-foreground aria-selected:text-foreground border-transparent text-muted-foreground hover:text-foreground max-md:py-3"
            >
              {t.name()}
            </button>
          )}
        </For>
      </div>
      <div
        role="tabpanel"
        id={`tabinhalt-${activeTab()}`}
        aria-labelledby={`tab-${activeTab()}`}
        class="flex flex-col gap-6"
      >
        <Show when={activeTab() === "abrufen"}>
          <SettingsSection title={m.zeitplan_titel()} text={m.zeitplan_intro()}>
            <ScheduleSettings />
          </SettingsSection>
          <SettingsSection title={m.postfach_titel()} text={m.postfach_intro()}>
            <Loading fallback={<LoadingText />}>
              <MailboxForm
                saved={mail().data}
                presets={mail().presets}
                onChanged={() => refresh(mail)}
              />
            </Loading>
          </SettingsSection>
        </Show>
        <Show when={activeTab() === "ki"}>
          <SettingsSection title={m.zugang_titel()} text={m.zugang_intro()}>
            <Access />
          </SettingsSection>
        </Show>
        <Show when={activeTab() === "ueber"}>
          <SettingsSection title={m.ueber_titel()} text={m.ueber_intro()}>
            <div class="flex max-w-xs flex-col gap-4">
              <WindowPicker />
              <p class="tabular-nums" translate="no">
                {m.version({ version: __APP_VERSION__ })}
              </p>
              <ul class="flex flex-col gap-1.5">
                <For each={LINKS}>
                  {(l) => (
                    <li>
                      <a
                        href={l.url}
                        target="_blank"
                        rel="noopener"
                        class="underline underline-offset-4 hover:text-muted-foreground"
                      >
                        {l.name()}
                      </a>
                    </li>
                  )}
                </For>
              </ul>
            </div>
          </SettingsSection>
        </Show>
        {/* Am Handy fehlt die Seitenleiste mit Farben und Sprache: dort stehen sie hier, unter jedem Tab */}
        <div class="md:hidden">
          <SettingsSection title={m.darstellung_titel()} text={m.darstellung_intro()}>
            <div class="flex max-w-xs flex-col gap-3">
              <ThemePicker />
              <LanguagePicker />
            </div>
          </SettingsSection>
        </div>
      </div>
    </>
  );
};

const MailboxForm = (props: {
  saved: MailSettings | null;
  presets: Record<string, { host: string; port: number }>;
  onChanged: () => void;
}) => {
  const [host, setHost] = createSignal(props.saved?.host ?? "");
  const [port, setPort] = createSignal(String(props.saved?.port ?? 993));
  const [notice, setNotice] = createSignal<string | null>(null);
  const [confirmRemove, setConfirmRemove] = createSignal(false);
  const save = createAction();
  const test = createAction();

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    setNotice(null);
    const form = new FormData(event.currentTarget as HTMLFormElement);
    const ok = await save.run(() =>
      api.saveMailSettings({
        host: host().trim(),
        port: Number(port()),
        user: String(form.get("user") ?? "").trim(),
        password: String(form.get("password") ?? ""),
        folder: String(form.get("folder") ?? "").trim(),
      }),
    );
    if (ok) {
      setNotice(m.postfach_gespeichert());
      props.onChanged();
    }
  };

  const testConnection = async () => {
    setNotice(null);
    await test.run(async () => {
      const { messages } = await api.testMail();
      setNotice(m.postfach_ok({ anzahl: messages }));
    });
  };

  return (
    <form class="flex flex-col gap-4" onSubmit={submit}>
      <ErrorMessage text={save.error() ?? test.error()} />
      <StatusMessage text={notice()} />
      <Show when={!props.saved}>
        <p class="text-muted-foreground">{m.postfach_keins()}</p>
      </Show>
      <ServerFields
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
        value={props.saved?.user ?? ""}
      />
      <Input
        label={m.postfach_passwort()}
        name="password"
        type="password"
        autocomplete="new-password"
        required={!props.saved?.hasPassword}
        hint={props.saved?.hasPassword ? m.gespeichert() : m.postfach_passwort_hinweis()}
      />
      <Input
        label={m.postfach_ordner()}
        name="folder"
        spellcheck={false}
        autocapitalize="off"
        value={props.saved?.folder ?? "INBOX"}
      />
      <div class="flex flex-wrap gap-2 pt-1">
        <Button type="submit" disabled={save.running()}>
          {m.speichern()}
        </Button>
        <Show when={props.saved}>
          <Button variant="outline" disabled={test.running()} onClick={testConnection}>
            {test.running() ? m.postfach_testet() : m.postfach_testen()}
          </Button>
          <Button
            variant="ghost"
            class="text-danger sm:ms-auto"
            onClick={() => setConfirmRemove(true)}
          >
            {m.postfach_entfernen()}
          </Button>
        </Show>
      </div>
      <Show when={confirmRemove()}>
        <ConfirmDialog
          title={m.postfach_entfernen()}
          text={m.postfach_entfernen_frage()}
          confirmLabel={m.entfernen()}
          onCancel={() => setConfirmRemove(false)}
          onConfirm={async () => {
            await api.deleteMailSettings();
            setConfirmRemove(false);
            setNotice(null);
            props.onChanged();
          }}
        />
      </Show>
    </form>
  );
};

/** Anbieter-Vorlage, Server und Port; eine Vorlage füllt Server und Port aus */
const ServerFields = (props: {
  presets: Record<string, { host: string; port: number }>;
  host: string;
  port: string;
  onHost: (host: string) => void;
  onPort: (port: string) => void;
}) => {
  const provider = () =>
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
        <option value="" selected={provider() === ""}>
          {m.postfach_eigener()}
        </option>
        <For each={Object.keys(props.presets)}>
          {(key) => (
            <option value={key} selected={provider() === key} translate="no">
              {PROVIDER_NAMES[key] ?? key}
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
