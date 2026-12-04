/** Anbieter-Vorlage mit Server und Port, für das Postfach (IMAP) und den Versand (SMTP) in den Einstellungen. */
import { For } from "solid-js";
import { Input } from "../components/input.tsx";
import { Select } from "../components/select.tsx";
import { m } from "../paraglide/messages.js";

// i18n-ignore: Namen der Anbieter
const PROVIDER_NAMES: Record<string, string> = {
  gmail: "Gmail",
  gmx: "GMX",
  webde: "web.de",
  posteo: "Posteo",
  mailboxorg: "mailbox.org",
};

/** Anbieter-Vorlage, Server und Port; eine Vorlage füllt Server und Port aus */
export const ServerFields = (props: {
  presets: Record<string, { host: string; port: number }>;
  host: string;
  port: string;
  /** Beschriftung des Servers (IMAP oder SMTP) und Hinweis zum Port */
  label: string;
  portHint: string;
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
          label={props.label}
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
      <p class="-mt-2 text-meta text-muted-foreground">{props.portHint}</p>
    </>
  );
};
