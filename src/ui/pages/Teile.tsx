/** Kleine Bausteine, die mehrere Seiten teilen. */
import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";
import { Badge } from "../components/badge.tsx";
import { m } from "../paraglide/messages.js";

export const Fehler = (props: { text: string | null }) => (
  <Show when={props.text}>
    <p role="alert" class="rounded-md border border-danger px-3 py-2 text-danger">
      {props.text}
    </p>
  </Show>
);

export const Leer = (props: { children: JSX.Element }) => (
  <p class="rounded-md border border-dashed border-border px-4 py-6 text-center text-muted-foreground">
    {props.children}
  </p>
);

export const Abschnitt = (props: {
  titel: string;
  aktion?: JSX.Element;
  children: JSX.Element;
}) => (
  <section class="flex flex-col gap-3">
    <div class="flex items-center justify-between gap-3">
      <h2 class="font-semibold text-[15px]">{props.titel}</h2>
      {props.aktion}
    </div>
    {props.children}
  </section>
);

const runStatus = {
  running: { ton: "warning", text: m.status_running },
  waiting: { ton: "warning", text: m.status_waiting },
  ok: { ton: "success", text: m.status_ok },
  failed: { ton: "danger", text: m.status_failed },
  login_required: { ton: "warning", text: m.status_login_required },
} as const;

export const RunBadge = (props: { status: keyof typeof runStatus }) => (
  <Badge ton={runStatus[props.status].ton}>{runStatus[props.status].text()}</Badge>
);

const deliveryStatus = {
  pending: { ton: "warning", text: m.zustellung_pending },
  sent: { ton: "success", text: m.zustellung_sent },
  failed: { ton: "danger", text: m.zustellung_failed },
} as const;

export const DeliveryBadge = (props: { status: keyof typeof deliveryStatus }) => (
  <Badge ton={deliveryStatus[props.status].ton}>{deliveryStatus[props.status].text()}</Badge>
);

export const Textarea = (props: {
  label: string;
  name: string;
  value?: string;
  hinweis?: string;
  rows?: number;
}) => (
  <label class="flex flex-col gap-1.5">
    <span class="font-medium">{props.label}</span>
    <textarea
      name={props.name}
      rows={props.rows ?? 3}
      class="rounded-md border border-control-border bg-background px-3 py-2 font-mono text-[12px] outline-hidden focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-foreground"
    >
      {props.value ?? ""}
    </textarea>
    <Show when={props.hinweis}>
      <span class="text-[12px] text-muted-foreground">{props.hinweis}</span>
    </Show>
  </label>
);

/** Nachricht eines Fehlers für die Anzeige */
export const meldung = (error: unknown) => (error instanceof Error ? error.message : String(error));
