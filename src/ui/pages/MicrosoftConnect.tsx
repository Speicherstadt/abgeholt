/**
 * „Mit Microsoft verbinden“ im Postfach für Einmalcodes (#85): Adresse, Ordner, auf Wunsch eine eigene App bei
 * Microsoft (Client-ID, Mandant), und der Gerätecode: Abgeholt zeigt Code und Link, du bestätigst bei Microsoft, dann
 * ist das Konto verbunden. Ein Passwortfeld gibt es bei Microsoft nicht. Die Felder gehören zum Formular des Postfachs,
 * damit „Speichern“ Adresse und Ordner mitnimmt.
 */
import { Copy } from "lucide";
import { createSignal, onSettled, Show } from "solid-js";
import { api, type MailSettings, type MicrosoftStatus } from "../api.ts";
import { Button, buttonClasses } from "../components/button.tsx";
import { Icon } from "../components/icon.tsx";
import { Input } from "../components/input.tsx";
import { errorText } from "../errors.ts";
import { m } from "../paraglide/messages.js";
import { createAction, ErrorMessage } from "./Shared.tsx";

// i18n-ignore: Wert des Mandanten bei Microsoft, kein Text
const DEFAULT_TENANT = "common";

/** Verständlicher Satz zu einem beendeten Verbinden, das nicht geklappt hat */
function failureText(status: MicrosoftStatus): string | null {
  if (status.status === "declined") return m.microsoft_declined();
  if (status.status === "expired") return m.microsoft_expired();
  if (status.status !== "failed") return null;
  // Wie die Fehler der Aktionen: Code übersetzen, Microsofts Antwort dahinter, sonst die Meldung des Servers
  const { message, messageCode, detail } = status;
  return errorText(
    Object.assign(new Error(message ?? ""), {
      ...(messageCode ? { messageCode } : {}),
      ...(detail ? { detail } : {}),
    }),
  );
}

/** Stand des gespeicherten Kontos: verbunden oder „gilt nicht mehr“ */
const ConnectionState = (props: { saved: MailSettings }) => (
  <Show
    when={props.saved.microsoft?.needsReconnect}
    fallback={
      <p class="rounded-lg border border-border bg-muted px-4 py-3">
        {m.microsoft_connected({ user: props.saved.user })}
      </p>
    }
  >
    <p role="alert" class="rounded-md border border-danger px-3 py-2 text-danger">
      {m.microsoft_needs_reconnect()}
    </p>
  </Show>
);

/** Eigene App bei Microsoft; offen, wenn Abgeholt keine Client-ID mitbringt oder eine eigene gespeichert ist */
const OwnApp = (props: { saved: MailSettings | null; builtIn: boolean }) => (
  <details
    class="group rounded-lg border border-border px-4 py-3"
    open={!props.builtIn || Boolean(props.saved?.microsoft?.clientId)}
  >
    <summary class="cursor-pointer font-medium max-md:py-2">{m.microsoft_own_app()}</summary>
    <div class="mt-3 flex flex-col gap-4">
      <p class="text-meta text-muted-foreground">
        {props.builtIn ? m.microsoft_own_app_hint() : m.microsoft_own_app_required()}
      </p>
      <Input
        label={m.microsoft_client_id()}
        name="clientId"
        required={!props.builtIn}
        spellcheck={false}
        autocapitalize="off"
        autocomplete="off"
        pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
        value={props.saved?.microsoft?.clientId ?? ""}
      />
      <Input
        label={m.microsoft_tenant()}
        name="tenant"
        spellcheck={false}
        autocapitalize="off"
        autocomplete="off"
        placeholder={DEFAULT_TENANT}
        hint={m.microsoft_tenant_hint()}
        value={
          props.saved?.microsoft?.tenant === DEFAULT_TENANT
            ? ""
            : (props.saved?.microsoft?.tenant ?? "")
        }
      />
    </div>
  </details>
);

/** Code zum Eintippen und Link zu Microsoft, solange das Verbinden läuft */
type Pending = { userCode: string; verificationUri: string };

/** Code und Link, solange Microsoft auf deine Bestätigung wartet */
const PendingCode = (props: { pending: Pending; onCancel: () => void }) => {
  const [copied, setCopied] = createSignal(false);
  // Nur ein https-Link von Microsoft wird zum Link
  const link = () =>
    props.pending.verificationUri.startsWith("https://") ? props.pending.verificationUri : null;
  return (
    <div class="flex flex-col gap-3 rounded-lg border border-border px-4 py-3">
      <p>{m.microsoft_code_step()}</p>
      <div class="flex flex-col gap-1.5">
        <span class="font-medium">{m.microsoft_code()}</span>
        <div class="flex items-center gap-2">
          <code
            class="rounded-md bg-muted px-3 py-2 font-mono font-semibold text-title tracking-widest"
            translate="no"
          >
            {props.pending.userCode}
          </code>
          <Button
            size="sm"
            variant="icon"
            aria-label={copied() ? m.copied() : m.copy()}
            title={copied() ? m.copied() : m.copy()}
            onClick={() => {
              void navigator.clipboard?.writeText(props.pending.userCode);
              setCopied(true);
            }}
          >
            <Icon icon={Copy} />
          </Button>
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <Show when={link()}>
          {(url) => (
            <a
              href={url()}
              target="_blank"
              rel="noopener"
              class={buttonClasses({ variant: "primary", size: "md" })}
            >
              {m.microsoft_open()}
            </a>
          )}
        </Show>
        <Button variant="ghost" onClick={props.onCancel}>
          {m.cancel()}
        </Button>
      </div>
      <p role="status" class="text-muted-foreground">
        {m.microsoft_waiting()}
      </p>
    </div>
  );
};

/** Solange Microsoft wartet, alle zwei Sekunden nach dem Stand fragen; `onDone` bekommt das Ende */
function watchStatus(pending: () => Pending | null, onDone: (status: MicrosoftStatus) => void) {
  onSettled(() => {
    const timer = setInterval(async () => {
      if (!pending()) return;
      const next = await api.microsoftStatus().catch(() => null);
      if (next && next.status !== "pending") onDone(next);
    }, 2000);
    return () => clearInterval(timer);
  });
}

/** Knopf zum Verbinden: „Mit Microsoft verbinden“, bei einem verbundenen Konto „Erneut verbinden“ */
const ConnectButton = (props: {
  connected: boolean;
  running: boolean;
  onClick: (event: MouseEvent) => void;
}) => (
  <div>
    <Button
      variant={props.connected ? "outline" : "primary"}
      disabled={props.running}
      onClick={props.onClick}
    >
      {props.running
        ? m.microsoft_connecting()
        : props.connected
          ? m.microsoft_reconnect()
          : m.microsoft_connect()}
    </Button>
  </div>
);

/** Felder und Ablauf von „Mit Microsoft verbinden“; `onConnected` lädt das Postfach neu */
export const MicrosoftConnect = (props: {
  saved: MailSettings | null;
  builtInClientId: boolean;
  onConnected: (user: string) => void;
}) => {
  const [pending, setPending] = createSignal<Pending | null>(null);
  const [failure, setFailure] = createSignal<string | null>(null);
  const start = createAction();
  const connected = () => Boolean(props.saved?.microsoft);

  watchStatus(pending, (next) => {
    setPending(null);
    if (next.status === "connected") props.onConnected(next.user ?? "");
    else setFailure(failureText(next));
  });

  const connect = (event: MouseEvent) => {
    const form = (event.currentTarget as HTMLButtonElement).form;
    if (!form?.reportValidity()) return;
    const data = new FormData(form);
    setFailure(null);
    void start.run(async () => {
      const started = await api.startMicrosoft({
        user: String(data.get("user") ?? "").trim(),
        folder: String(data.get("folder") ?? "").trim(),
        clientId: String(data.get("clientId") ?? "").trim(),
        tenant: String(data.get("tenant") ?? "").trim(),
      });
      setPending({ userCode: started.userCode, verificationUri: started.verificationUri });
    });
  };

  const cancel = async () => {
    await api.cancelMicrosoft().catch(() => {});
    setPending(null);
  };

  return (
    <>
      <p class="text-muted-foreground">{m.microsoft_intro()}</p>
      <Show when={props.saved?.microsoft && props.saved}>
        {(saved) => <ConnectionState saved={saved()} />}
      </Show>
      <Input
        label={m.microsoft_address()}
        name="user"
        type="email"
        required
        autocomplete="email"
        spellcheck={false}
        autocapitalize="off"
        hint={m.microsoft_address_hint()}
        value={props.saved?.user ?? ""}
      />
      <Input
        label={m.mailbox_folder()}
        name="folder"
        spellcheck={false}
        autocapitalize="off"
        value={props.saved?.folder ?? "INBOX"}
      />
      <OwnApp saved={props.saved} builtIn={props.builtInClientId} />
      <ErrorMessage text={start.error() ?? failure()} />
      <Show
        when={pending()}
        fallback={
          <ConnectButton connected={connected()} running={start.running()} onClick={connect} />
        }
      >
        {(current) => <PendingCode pending={current()} onCancel={() => void cancel()} />}
      </Show>
    </>
  );
};
