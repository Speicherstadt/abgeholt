/**
 * Einstellungen › Zugang für KI-Assistenten und Programme, wie in Haben: Schalter, API-Tokens mit Rechten (der Klartext
 * erscheint einmal, mit dem Befehl für Claude Code), Widerrufen mit Rückfrage und die letzten Aufrufe.
 */
import { Copy, KeyRound, Plus } from "lucide";
import { createMemo, createSignal, For, Loading, refresh, Show } from "solid-js";
import { type AccessSettings, type AccessToken, api, type TokenScope, zeit } from "../api.ts";
import { Badge } from "../components/badge.tsx";
import { Button } from "../components/button.tsx";
import { Dialog } from "../components/dialog.tsx";
import { Icon } from "../components/icon.tsx";
import { Input } from "../components/input.tsx";
import { m } from "../paraglide/messages.js";
import { aktion, Bestaetigung, Fehler, Laedt, Leer } from "./Teile.tsx";

const rechtText: Record<TokenScope, () => string> = {
  lesen: m.recht_lesen,
  abrufen: m.recht_abrufen,
};

/** Adresse des MCP-Endpunkts dieser App */
const mcpAdresse = () => `${location.origin}/api/mcp`;

export const Zugang = () => {
  const zugang = createMemo(() => api.access());
  return (
    <Loading fallback={<Laedt />}>
      <ZugangInhalt zugang={zugang()} onGeaendert={() => refresh(zugang)} />
    </Loading>
  );
};

const ZugangInhalt = (props: { zugang: AccessSettings; onGeaendert: () => void }) => {
  const schalten = aktion();
  // Sofort umschalten, nicht erst nach dem Neuladen; scheitert das Speichern, zurück
  const [an, setAn] = createSignal(props.zugang.enabled);
  const [anlegen, setAnlegen] = createSignal(false);
  const [widerrufen, setWiderrufen] = createSignal<AccessToken | null>(null);
  const aktive = () => props.zugang.tokens.filter((t) => !t.revokedAt);
  return (
    <div class="flex flex-col gap-5">
      <Fehler text={schalten.fehler()} />
      <label class="flex min-h-9 items-center gap-3">
        <input
          type="checkbox"
          class="size-4 accent-primary"
          checked={an()}
          disabled={schalten.laeuft()}
          onChange={(e) => {
            const neu = e.currentTarget.checked;
            setAn(neu);
            void schalten
              .ausfuehren(() => api.setAccess(neu))
              .then((ok) => {
                if (!ok) setAn(!neu);
                props.onGeaendert();
              });
          }}
        />
        <span class="flex flex-col">
          <span class="font-medium">{m.zugang_an()}</span>
          <span class="text-meta text-muted-foreground">{m.zugang_an_hinweis()}</span>
        </span>
      </label>

      <div class="flex flex-col gap-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="font-medium">{m.tokens_titel()}</h3>
          <Button size="sm" variant="outline" onClick={() => setAnlegen(true)}>
            <Icon icon={Plus} />
            {m.token_anlegen()}
          </Button>
        </div>
        <Show when={aktive().length > 0} fallback={<Leer>{m.tokens_leer()}</Leer>}>
          <ul class="divide-y divide-border rounded-lg border border-border">
            <For each={aktive()}>
              {(t) => <TokenZeile token={t} onWiderrufen={() => setWiderrufen(t)} />}
            </For>
          </ul>
        </Show>
      </div>

      <Aufrufe calls={props.zugang.calls} />

      <Show when={anlegen()}>
        <TokenDialog
          onFertig={() => {
            setAnlegen(false);
            props.onGeaendert();
          }}
        />
      </Show>
      <Show when={widerrufen()}>
        {(t) => (
          <Bestaetigung
            titel={m.token_widerrufen()}
            text={m.token_widerrufen_frage({ name: t().name })}
            knopf={m.token_widerrufen()}
            onNein={() => setWiderrufen(null)}
            onJa={async () => {
              await api.revokeToken(t().id);
              setWiderrufen(null);
              props.onGeaendert();
            }}
          />
        )}
      </Show>
    </div>
  );
};

const TokenZeile = (props: { token: AccessToken; onWiderrufen: () => void }) => (
  <li class="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
    <div class="flex min-w-0 flex-1 flex-col">
      <span class="flex flex-wrap items-center gap-2">
        <span class="font-medium">{props.token.name}</span>
        <For each={props.token.scopes}>{(s) => <Badge>{rechtText[s]()}</Badge>}</For>
      </span>
      <span class="text-meta text-muted-foreground">
        <span class="font-mono" translate="no">
          {props.token.prefix}…
        </span>{" "}
        ·{" "}
        {props.token.lastUsedAt
          ? m.token_genutzt({ zeit: zeit(props.token.lastUsedAt) })
          : m.token_nie_genutzt()}
      </span>
    </div>
    <Button size="sm" variant="ghost" class="text-danger" onClick={props.onWiderrufen}>
      {m.token_widerrufen()}
    </Button>
  </li>
);

const Aufrufe = (props: { calls: AccessSettings["calls"] }) => (
  <Show when={props.calls.length > 0}>
    <details class="rounded-lg border border-border px-4 py-3">
      <summary class="cursor-pointer font-medium">
        {m.aufrufe_titel({ anzahl: props.calls.length })}
      </summary>
      <ol class="mt-3 flex flex-col gap-1.5">
        <For each={props.calls}>
          {(call) => (
            <li class="flex flex-wrap items-baseline gap-x-3 text-meta">
              <span class="text-muted-foreground tabular-nums">{zeit(call.at)}</span>
              <span class="font-mono" translate="no">
                {call.was}
              </span>
              <span class="text-muted-foreground">{call.tokenName ?? "–"}</span>
              <Show when={!call.ok}>
                <Badge ton="danger">{m.aufruf_fehler()}</Badge>
              </Show>
            </li>
          )}
        </For>
      </ol>
    </details>
  </Show>
);

const TokenDialog = (props: { onFertig: () => void }) => {
  const speichern = aktion();
  const [neu, setNeu] = createSignal<string | null>(null);
  const absenden = async (event: SubmitEvent) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    const scopes = form.getAll("scope").map(String) as TokenScope[];
    await speichern.ausfuehren(async () => {
      const t = await api.createToken(String(form.get("name")).trim(), scopes);
      setNeu(t.token);
    });
  };
  return (
    <Dialog
      offen
      titel={m.token_anlegen()}
      onSchliessen={props.onFertig}
      aktionen={
        <Show
          when={neu()}
          fallback={
            <>
              <Button variant="outline" onClick={props.onFertig}>
                {m.abbrechen()}
              </Button>
              <Button type="submit" form="token-formular" disabled={speichern.laeuft()}>
                <Icon icon={KeyRound} />
                {m.token_erstellen()}
              </Button>
            </>
          }
        >
          <Button onClick={props.onFertig}>{m.fertig()}</Button>
        </Show>
      }
    >
      <Show
        when={neu()}
        fallback={<TokenFormular fehler={speichern.fehler()} onSubmit={absenden} />}
      >
        {(token) => <NeuesToken token={token()} />}
      </Show>
    </Dialog>
  );
};

const TokenFormular = (props: { fehler: string | null; onSubmit: (e: SubmitEvent) => void }) => (
  <form id="token-formular" class="flex flex-col gap-4" onSubmit={props.onSubmit}>
    <Fehler text={props.fehler} />
    <Input
      label={m.token_name()}
      name="name"
      required
      placeholder={m.token_name_platzhalter()}
      spellcheck={false}
      autocapitalize="off"
    />
    <fieldset class="flex flex-col gap-2">
      <legend class="mb-1 font-medium">{m.token_rechte()}</legend>
      <label class="flex items-start gap-2">
        <input
          type="checkbox"
          name="scope"
          value="lesen"
          checked
          class="mt-0.5 size-4 accent-primary"
        />
        <span class="flex flex-col">
          {m.recht_lesen()}
          <span class="text-meta text-muted-foreground">{m.recht_lesen_hinweis()}</span>
        </span>
      </label>
      <label class="flex items-start gap-2">
        <input
          type="checkbox"
          name="scope"
          value="abrufen"
          checked
          class="mt-0.5 size-4 accent-primary"
        />
        <span class="flex flex-col">
          {m.recht_abrufen()}
          <span class="text-meta text-muted-foreground">{m.recht_abrufen_hinweis()}</span>
        </span>
      </label>
    </fieldset>
  </form>
);

/** Das Token einmal im Klartext, dazu der Befehl für Claude Code */
const NeuesToken = (props: { token: string }) => {
  const befehl = () =>
    `claude mcp add --transport http abgeholt ${mcpAdresse()} --header "Authorization: Bearer ${props.token}"`;
  const [kopiert, setKopiert] = createSignal<string | null>(null);
  const kopieren = (text: string, was: string) =>
    void navigator.clipboard.writeText(text).then(() => setKopiert(was));
  return (
    <div class="flex flex-col gap-4">
      <p role="status" class="text-success">
        {m.token_einmal()}
      </p>
      <Kopierfeld
        label={m.token_name_feld()}
        text={props.token}
        onKopieren={() => kopieren(props.token, "token")}
        kopiert={kopiert() === "token"}
      />
      <Kopierfeld
        label={m.token_claude_code()}
        text={befehl()}
        onKopieren={() => kopieren(befehl(), "befehl")}
        kopiert={kopiert() === "befehl"}
      />
      <p class="text-meta text-muted-foreground">
        {m.token_andere_clients({ adresse: mcpAdresse() })}
      </p>
    </div>
  );
};

const Kopierfeld = (props: {
  label: string;
  text: string;
  kopiert: boolean;
  onKopieren: () => void;
}) => (
  <div class="flex flex-col gap-1.5">
    <span class="font-medium">{props.label}</span>
    <div class="flex items-start gap-2">
      <code
        class="min-w-0 flex-1 break-all rounded-md bg-muted px-3 py-2 font-mono text-meta"
        translate="no"
      >
        {props.text}
      </code>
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
