/**
 * Zugang zum Senden per E-Mail (Weitergabe an E-Mail-Ziele): der Zugang des Postfachs für Einmalcodes oder ein
 * eigener. Server und Port füllt die Vorlage des Anbieters aus; das Passwort erscheint nie, nur „Gespeichert“.
 */
import { createSignal, For, Show } from "solid-js";
import { api, type MailPreset, type MailSettings, type SmtpSettings } from "../api.ts";
import { Button } from "../components/button.tsx";
import { Input } from "../components/input.tsx";
import { m } from "../paraglide/messages.js";
import { ServerFields } from "./ServerFields.tsx";
import { ConfirmDialog, createAction, ErrorMessage, StatusMessage } from "./Shared.tsx";

type Source = SmtpSettings["source"];

/** SMTP-Server des Anbieters, dessen IMAP-Server im Postfach steht */
const smtpOf = (presets: Record<string, MailPreset>, imapHost: string | undefined) =>
  Object.values(presets).find((p) => p.host === imapHost)?.smtp;

const SOURCES: { id: Source; label: () => string }[] = [
  { id: "mailbox", label: m.smtp_source_mailbox },
  { id: "own", label: m.smtp_source_own },
];

/** Wahl des Zugangs; den des Postfachs gibt es erst, wenn eins eingerichtet ist */
const SourceChoice = (props: {
  source: Source;
  mailboxAvailable: boolean;
  onChoose: (source: Source) => void;
}) => (
  <fieldset class="flex flex-col gap-2">
    <legend class="mb-1.5 font-medium">{m.smtp_source()}</legend>
    <For each={SOURCES}>
      {(s) => (
        <label class="flex min-h-9 items-center gap-2 max-md:min-h-11">
          <input
            type="radio"
            name="source"
            class="size-4 accent-primary"
            value={s.id}
            checked={props.source === s.id}
            disabled={s.id === "mailbox" && !props.mailboxAvailable}
            onChange={() => props.onChoose(s.id)}
          />
          {s.label()}
        </label>
      )}
    </For>
    <Show when={!props.mailboxAvailable}>
      <p class="text-meta text-muted-foreground">{m.smtp_source_mailbox_missing()}</p>
    </Show>
  </fieldset>
);

/** Benutzer und Passwort: eigene Felder oder der Hinweis, dass sie aus dem Postfach kommen */
const Credentials = (props: {
  source: Source;
  saved: SmtpSettings | null;
  mailboxUser: string;
}) => {
  const own = () => (props.saved?.source === "own" ? props.saved : null);
  return (
    <Show
      when={props.source === "own"}
      fallback={
        <p class="text-muted-foreground">{m.smtp_mailbox_user({ user: props.mailboxUser })}</p>
      }
    >
      <Input
        label={m.mailbox_user()}
        name="user"
        required
        autocomplete="off"
        spellcheck={false}
        autocapitalize="off"
        value={own()?.user ?? ""}
      />
      <Input
        label={m.mailbox_password()}
        name="password"
        type="password"
        autocomplete="new-password"
        required={!own()?.hasPassword}
        hint={own()?.hasPassword ? m.saved() : m.smtp_password_hint()}
      />
    </Show>
  );
};

export const SmtpForm = (props: {
  saved: SmtpSettings | null;
  mailbox: MailSettings | null;
  presets: Record<string, MailPreset>;
  onChanged: () => void;
}) => {
  const fromMailbox = () => smtpOf(props.presets, props.mailbox?.host);
  const [source, setSource] = createSignal<Source>(
    () => props.saved?.source ?? (props.mailbox ? "mailbox" : "own"),
  );
  const [host, setHost] = createSignal(
    () => props.saved?.host ?? (props.mailbox ? (fromMailbox()?.host ?? "") : ""),
  );
  const [port, setPort] = createSignal(() =>
    String(props.saved?.port ?? (props.mailbox ? (fromMailbox()?.port ?? 465) : 465)),
  );
  const [notice, setNotice] = createSignal<string | null>(null);
  const [confirmRemove, setConfirmRemove] = createSignal(false);
  const save = createAction();
  const test = createAction();
  const smtpPresets = () =>
    Object.fromEntries(Object.entries(props.presets).map(([key, p]) => [key, p.smtp]));

  const choose = (next: Source) => {
    setSource(next);
    const preset = fromMailbox();
    if (next === "mailbox" && !host() && preset) {
      setHost(preset.host);
      setPort(String(preset.port));
    }
  };

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    setNotice(null);
    const form = new FormData(event.currentTarget as HTMLFormElement);
    const server = { host: host().trim(), port: Number(port()) };
    const own = {
      user: String(form.get("user") ?? "").trim(),
      password: String(form.get("password") ?? ""),
    };
    const body =
      source() === "mailbox"
        ? { source: "mailbox", ...server }
        : { source: "own", ...server, ...own };
    const ok = await save.run(() => api.saveSmtpSettings(body));
    if (ok) {
      setNotice(m.mailbox_saved());
      props.onChanged();
    }
  };

  const sendTest = () => {
    setNotice(null);
    void test.run(async () => {
      const { to } = await api.testSmtp();
      setNotice(m.smtp_test_sent({ to }));
    });
  };

  return (
    <form class="flex flex-col gap-4" onSubmit={submit}>
      <ErrorMessage text={save.error() ?? test.error()} />
      <StatusMessage text={notice()} />
      <Show when={!props.saved}>
        <p class="text-muted-foreground">{m.smtp_none()}</p>
      </Show>
      <SourceChoice source={source()} mailboxAvailable={!!props.mailbox} onChoose={choose} />
      <ServerFields
        presets={smtpPresets()}
        host={host()}
        port={port()}
        label={m.smtp_server()}
        portHint={m.smtp_port_hint()}
        onHost={setHost}
        onPort={setPort}
      />
      <Credentials source={source()} saved={props.saved} mailboxUser={props.mailbox?.user ?? ""} />
      <p class="text-meta text-muted-foreground">{m.smtp_sender_hint()}</p>
      <div class="flex flex-wrap gap-2 pt-1">
        <Button type="submit" disabled={save.running()}>
          {m.save()}
        </Button>
        <Show when={props.saved}>
          <Button variant="outline" disabled={test.running()} onClick={sendTest}>
            {test.running() ? m.smtp_testing() : m.smtp_test()}
          </Button>
          <Button
            variant="ghost"
            class="text-danger sm:ms-auto"
            onClick={() => setConfirmRemove(true)}
          >
            {m.smtp_remove()}
          </Button>
        </Show>
      </div>
      <Show when={confirmRemove()}>
        <ConfirmDialog
          title={m.smtp_remove()}
          text={m.smtp_remove_question()}
          confirmLabel={m.remove()}
          onCancel={() => setConfirmRemove(false)}
          onConfirm={async () => {
            await api.deleteSmtpSettings();
            setConfirmRemove(false);
            setNotice(null);
            props.onChanged();
          }}
        />
      </Show>
    </form>
  );
};
