/** Kleine Bausteine, die mehrere Seiten teilen. */
import type { JSX } from "@solidjs/web";
import { Copy } from "lucide";
import { createSignal, Show } from "solid-js";
import { Badge } from "../components/badge.tsx";
import { Button } from "../components/button.tsx";
import { Dialog } from "../components/dialog.tsx";
import { Icon } from "../components/icon.tsx";
import { m } from "../paraglide/messages.js";

/** Fehler einer Aktion; role=alert, damit Screenreader ihn sofort ansagen */
export const Fehler = (props: { text: string | null }) => (
  <Show when={props.text}>
    <p role="alert" class="rounded-md border border-danger px-3 py-2 text-danger">
      {props.text}
    </p>
  </Show>
);

/** Rückmeldung nach einer Aktion; die Live-Region bleibt stehen, nur der Text wechselt */
export const Meldung = (props: { text: string | null }) => (
  <p role="status" class="text-success empty:hidden">
    {props.text ?? ""}
  </p>
);

export const Leer = (props: { children: JSX.Element }) => (
  <p class="rounded-lg border border-dashed border-border px-4 py-10 text-center text-muted-foreground">
    {props.children}
  </p>
);

/** Kopf einer Seite: Titel, ein Satz zur Einordnung, rechts die Aktionen (höchstens eine primary) */
export const Kopf = (props: { titel: string; beschreibung?: string; aktionen?: JSX.Element }) => (
  <div class="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
    <div class="flex min-w-0 max-w-2xl flex-col gap-1">
      <h1 class="font-semibold text-seite tracking-tight">{props.titel}</h1>
      <Show when={props.beschreibung}>
        <p class="text-muted-foreground">{props.beschreibung}</p>
      </Show>
    </div>
    <Show when={props.aktionen}>
      <div class="flex flex-wrap gap-2">{props.aktionen}</div>
    </Show>
  </div>
);

export const Abschnitt = (props: {
  titel: string;
  aktion?: JSX.Element;
  children: JSX.Element;
}) => (
  <section class="flex flex-col gap-3">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h2 class="font-semibold text-titel">{props.titel}</h2>
      {props.aktion}
    </div>
    {props.children}
  </section>
);

/** Umrandete Fläche für Listen und Formulare */
export const Flaeche = (props: { children: JSX.Element; class?: string }) => (
  <div class={`rounded-lg border border-border bg-background ${props.class ?? ""}`}>
    {props.children}
  </div>
);

export const Laedt = () => <p class="text-muted-foreground">{m.laedt()}</p>;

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

/** Nachricht eines Fehlers für die Anzeige */
const meldung = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Eine Aktion mit Fehler und „läuft“: Solange sie läuft, ist der Knopf gesperrt (kein Doppelklick);
 * ein Fehler steht danach in `fehler`. Gibt zurück, ob sie geklappt hat.
 */
export function aktion() {
  const [laeuft, setLaeuft] = createSignal(false);
  const [fehler, setFehler] = createSignal<string | null>(null);
  const ausfuehren = async (fn: () => Promise<unknown>) => {
    if (laeuft()) return false;
    setFehler(null);
    setLaeuft(true);
    try {
      await fn();
      return true;
    } catch (error) {
      setFehler(meldung(error));
      return false;
    } finally {
      setLaeuft(false);
    }
  };
  return { laeuft, fehler, setFehler, ausfuehren };
}

/** Rückfrage vor etwas, das sich nicht rückgängig machen lässt (Löschen, Entfernen) */
export const Bestaetigung = (props: {
  titel: string;
  text: string;
  knopf: string;
  onJa: () => Promise<unknown>;
  onNein: () => void;
}) => {
  const ja = aktion();
  return (
    <Dialog
      offen
      titel={props.titel}
      onSchliessen={props.onNein}
      aktionen={
        <>
          <Button variant="outline" onClick={props.onNein}>
            {m.abbrechen()}
          </Button>
          <Button
            variant="danger"
            disabled={ja.laeuft()}
            onClick={() => void ja.ausfuehren(props.onJa)}
          >
            {props.knopf}
          </Button>
        </>
      }
    >
      <div class="flex flex-col gap-3">
        <Fehler text={ja.fehler()} />
        <p>{props.text}</p>
      </div>
    </Dialog>
  );
};

/** Text zum Kopieren (Token, Befehl, Auftrag) mit Knopf daneben */
export const Kopierfeld = (props: {
  label: string;
  text: string;
  /** Satz statt Token oder Befehl: normale Schrift, Umbruch zwischen Wörtern */
  fliesstext?: boolean;
  kopiert: boolean;
  onKopieren: () => void;
}) => (
  <div class="flex w-full flex-col gap-1.5">
    <span class="font-medium">{props.label}</span>
    <div class="flex items-start gap-2">
      <Show
        when={props.fliesstext}
        fallback={
          <code
            class="min-w-0 flex-1 break-all rounded-md bg-muted px-3 py-2 font-mono text-meta"
            translate="no"
          >
            {props.text}
          </code>
        }
      >
        <p class="min-w-0 flex-1 rounded-md bg-muted px-3 py-2">{props.text}</p>
      </Show>
      <Button
        size="sm"
        variant="icon"
        aria-label={props.kopiert ? m.kopiert() : m.kopieren()}
        title={props.kopiert ? m.kopiert() : m.kopieren()}
        onClick={props.onKopieren}
      >
        <Icon icon={Copy} />
      </Button>
    </div>
  </div>
);
