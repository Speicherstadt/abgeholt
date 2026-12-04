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
  { id: "abrufen", name: m.settings_fetch },
  { id: "ki", name: m.settings_ai },
  { id: "ueber", name: m.settings_about },
];

// i18n-ignore: Adressen
const LINKS = [
  { name: m.about_docs, url: "https://speicherstadt.org/abgeholt/" },
  { name: m.about_source, url: "https://github.com/Speicherstadt/abgeholt" },
  { name: m.about_license, url: "https://github.com/Speicherstadt/abgeholt/blob/main/LICENSE" },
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
      <PageHeader title={m.tab_settings()} />
      <div
        role="tablist"
        aria-label={m.tab_settings()}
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
          <SettingsSection title={m.schedule_title()} text={m.schedule_intro()}>
            <ScheduleSettings />
          </SettingsSection>
          <SettingsSection title={m.mailbox_title()} text={m.mailbox_intro()}>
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
          <SettingsSection title={m.access_title()} text={m.access_intro()}>
            <Access />
          </SettingsSection>
        </Show>
        <Show when={activeTab() === "ueber"}>
          <SettingsSection title={m.about_title()} text={m.about_intro()}>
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
          <SettingsSection title={m.appearance_title()} text={m.appearance_intro()}>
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
      setNotice(m.mailbox_saved());
      props.onChanged();
    }
  };

  const testConnection = async () => {
    setNotice(null);
    await test.run(async () => {
      const { messages } = await api.testMail();
      setNotice(m.mailbox_ok({ count: messages }));
    });
  };

  return (
    <form class="flex flex-col gap-4" onSubmit={submit}>
      <ErrorMessage text={save.error() ?? test.error()} />
      <StatusMessage text={notice()} />
      <Show when={!props.saved}>
        <p class="text-muted-foreground">{m.mailbox_none()}</p>
      </Show>
      <ServerFields
        presets={props.presets}
        host={host()}
        port={port()}
        onHost={setHost}
        onPort={setPort}
      />
      <Input
        label={m.mailbox_user()}
        name="user"
        required
        autocomplete="off"
        spellcheck={false}
        autocapitalize="off"
        value={props.saved?.user ?? ""}
      />
      <Input
        label={m.mailbox_password()}
        name="password"
        type="password"
        autocomplete="new-password"
        required={!props.saved?.hasPassword}
        hint={props.saved?.hasPassword ? m.saved() : m.mailbox_password_hint()}
      />
      <Input
        label={m.mailbox_folder()}
        name="folder"
        spellcheck={false}
        autocapitalize="off"
        value={props.saved?.folder ?? "INBOX"}
      />
      <div class="flex flex-wrap gap-2 pt-1">
        <Button type="submit" disabled={save.running()}>
          {m.save()}
        </Button>
        <Show when={props.saved}>
          <Button variant="outline" disabled={test.running()} onClick={testConnection}>
            {test.running() ? m.mailbox_testing() : m.mailbox_test()}
          </Button>
          <Button
            variant="ghost"
            class="text-danger sm:ms-auto"
            onClick={() => setConfirmRemove(true)}
          >
            {m.mailbox_remove()}
          </Button>
        </Show>
      </div>
      <Show when={confirmRemove()}>
        <ConfirmDialog
          title={m.mailbox_remove()}
          text={m.mailbox_remove_question()}
          confirmLabel={m.remove()}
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
        label={m.mailbox_provider()}
        onChange={(e) => {
          const preset = props.presets[e.currentTarget.value];
          if (preset) {
            props.onHost(preset.host);
            props.onPort(String(preset.port));
          }
        }}
      >
        <option value="" selected={provider() === ""}>
          {m.mailbox_custom()}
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
          label={m.mailbox_server()}
          required
          spellcheck={false}
          autocapitalize="off"
          value={props.host}
          onInput={(e) => props.onHost(e.currentTarget.value)}
        />
        <Input
          label={m.mailbox_port()}
          required
          inputmode="numeric"
          value={props.port}
          onInput={(e) => props.onPort(e.currentTarget.value)}
        />
      </div>
      <p class="-mt-2 text-meta text-muted-foreground">{m.mailbox_port_hint()}</p>
    </>
  );
};
