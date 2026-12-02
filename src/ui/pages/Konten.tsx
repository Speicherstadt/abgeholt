import { History, KeyRound, LogIn, Pencil, Plus, RefreshCw } from "lucide";
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  For,
  Loading,
  onSettled,
  refresh,
  Show,
} from "solid-js";
import { type Account, api, type Recipe, zeit } from "../api.ts";
import { Button } from "../components/button.tsx";
import { Icon } from "../components/icon.tsx";
import { vorgemerktesRezept } from "../navigation.ts";
import { m } from "../paraglide/messages.js";
import { ueberblick, ueberblickNeu } from "../ueberblick.ts";
import { Anmeldung, CodeDialog, Protokoll, RunSummary } from "./KontoDialoge.tsx";
import { KontoFormular } from "./KontoFormular.tsx";
import { aktion, Fehler, Flaeche, Kopf, Laedt, Leer, Meldung, RunBadge } from "./Teile.tsx";

/** Läuft für das Konto gerade etwas, das ein zweites Abrufen stören würde? */
const beschaeftigt = (a: Account) =>
  a.lastRun?.status === "running" || a.lastRun?.status === "waiting" || a.login?.status === "open";

type Schritt = "code" | "anmelden" | "erneut" | "abrufen";

/**
 * Der nächste sinnvolle Schritt für ein Konto. Nach „Anmeldung nötig“ ist das „Anmelden“, außer die Sitzung ist
 * schon neuer als der gescheiterte Abruf: Dann „Erneut abrufen“.
 */
const naechsterSchritt = (a: Account, browser: boolean): Schritt => {
  const run = a.lastRun;
  if (run?.status === "waiting" && run.prompt) return "code";
  if (browser && run?.status === "login_required")
    return a.sessionSavedAt && a.sessionSavedAt > run.startedAt ? "erneut" : "anmelden";
  if (browser && !a.sessionSavedAt && !run) return "anmelden";
  if (run?.status === "failed" || run?.status === "login_required") return "erneut";
  return "abrufen";
};

const schrittText: Record<Schritt, () => string> = {
  code: m.code_eingeben,
  anmelden: m.anmelden,
  erneut: m.erneut_abrufen,
  abrufen: m.abrufen,
};

const schrittIcon = { code: KeyRound, anmelden: LogIn, erneut: RefreshCw, abrufen: RefreshCw };

export const Konten = () => {
  const recipes = createMemo(() => api.recipes());
  const accounts = createMemo(() => api.accounts());
  const vorgemerkt = vorgemerktesRezept();
  const [formular, setFormular] = createSignal<{
    account: Account | null;
    recipeId?: string;
  } | null>(vorgemerkt ? { account: null, recipeId: vorgemerkt } : null);
  const [details, setDetails] = createSignal<Account | null>(null);
  const [verschoben, setVerschoben] = createSignal<ReadonlySet<string>>(new Set());
  const [meldungText, setMeldungText] = createSignal<string | null>(null);
  const ablauf = aktion();
  const alle = aktion();

  const laufend = beobachten(accounts, () => refresh(accounts));
  const nachAktion = () => {
    laufend.an();
    refresh(accounts);
    void ueberblickNeu();
  };

  const ausfuehren = (a: Account, schritt: Schritt) => {
    setMeldungText(null);
    if (schritt === "code") {
      const id = a.lastRun?.prompt?.id;
      setVerschoben((s) => new Set([...s].filter((x) => x !== id)));
      return;
    }
    void ablauf
      .ausfuehren(() => (schritt === "anmelden" ? api.startLogin(a.id) : api.startRun(a.id)))
      .then(nachAktion);
  };

  const alleAbrufen = () =>
    alle.ausfuehren(async () => {
      const { queued } = await api.startAll();
      setMeldungText(m.alle_eingereiht({ anzahl: queued }));
      await ueberblickNeu();
      nachAktion();
    });

  return (
    <>
      <Kopf
        titel={m.konten_titel()}
        beschreibung={m.konten_intro()}
        aktionen={
          <>
            <Button
              variant="outline"
              disabled={alle.laeuft() || ueberblick().fetchingAll}
              onClick={alleAbrufen}
            >
              <Icon
                icon={RefreshCw}
                class={ueberblick().fetchingAll ? "animate-spin" : undefined}
              />
              {ueberblick().fetchingAll ? m.alle_laufen() : m.alle_abrufen()}
            </Button>
            <Button onClick={() => setFormular({ account: null })}>
              <Icon icon={Plus} />
              {m.konto_anlegen()}
            </Button>
          </>
        }
      />
      <Fehler text={ablauf.fehler() ?? alle.fehler()} />
      <Meldung text={meldungText()} />
      <Loading fallback={<Laedt />}>
        <Show when={accounts().length > 0} fallback={<Leer>{m.konten_leer()}</Leer>}>
          <KontenListe
            accounts={accounts}
            recipes={recipes().data}
            gesperrt={ablauf.laeuft()}
            onSchritt={ausfuehren}
            onProtokoll={setDetails}
            onBearbeiten={(account) => setFormular({ account })}
          />
        </Show>
        <CodeAbfrage
          accounts={accounts()}
          verschoben={verschoben()}
          onVerschieben={(id) => setVerschoben((s) => new Set([...s, id]))}
          onBeantwortet={nachAktion}
        />
        <Show when={formular()}>
          {(f) => (
            <KontoFormular
              recipes={recipes().data}
              account={f().account}
              recipeId={f().recipeId}
              onFertig={() => {
                setFormular(null);
                refresh(accounts);
                void ueberblickNeu();
              }}
            />
          )}
        </Show>
      </Loading>
      <Show when={details()}>
        {(account) => <Protokoll account={account()} onSchliessen={() => setDetails(null)} />}
      </Show>
    </>
  );
};

const KontoZeile = (props: {
  account: Accessor<Account>;
  rezept: Recipe | undefined;
  gesperrt: boolean;
  onSchritt: (s: Schritt) => void;
  onAnmelden: () => void;
  onProtokoll: () => void;
  onBearbeiten: () => void;
}) => {
  const a = () => props.account();
  const browser = () => props.rezept?.kind === "browser";
  const schritt = () => naechsterSchritt(a(), browser());
  return (
    <li class="grid gap-x-6 gap-y-2 px-4 py-3 md:col-span-4 md:grid-cols-subgrid md:items-center">
      <div class="flex min-w-0 flex-col">
        <span class="truncate font-medium">{a().name}</span>
        <span class="truncate text-meta text-muted-foreground">
          {props.rezept?.name ?? a().recipeId} ·{" "}
          {props.rezept?.kind === "api" ? m.art_api() : m.art_browser()}
        </span>
      </div>
      <div class="min-w-0">
        <Anmeldung account={a()} browser={browser()} />
      </div>
      <div class="flex min-w-0 flex-col gap-0.5">
        <Show
          when={a().lastRun}
          fallback={<span class="text-muted-foreground">{m.noch_nie()}</span>}
        >
          {(run) => (
            <>
              <span class="flex flex-wrap items-center gap-2">
                <RunBadge status={run().status} />
                <span class="text-meta text-muted-foreground tabular-nums">
                  {zeit(run().startedAt)}
                </span>
              </span>
              <span class="line-clamp-2 break-words">
                <RunSummary run={run()} />
              </span>
            </>
          )}
        </Show>
      </div>
      {/* Vier feste Plätze für Symbole: in jeder Zeile stehen die Knöpfe genau untereinander */}
      <div class="grid grid-cols-[repeat(4,auto)] justify-start gap-1 md:justify-end">
        <Button
          size="sm"
          variant="icon"
          aria-label={m.schritt_fuer({ schritt: schrittText[schritt()](), name: a().name })}
          title={schrittText[schritt()]()}
          class={
            schritt() === "abrufen"
              ? undefined
              : "bg-warning-surface text-warning hover:bg-warning-surface hover:opacity-80"
          }
          disabled={props.gesperrt || (schritt() !== "code" && beschaeftigt(a()))}
          onClick={() => props.onSchritt(schritt())}
        >
          <Icon
            icon={schrittIcon[schritt()]}
            class={a().lastRun?.status === "running" ? "animate-spin" : undefined}
          />
        </Button>
        <Show
          when={browser() && schritt() !== "anmelden"}
          fallback={<span aria-hidden="true" class="size-8 max-md:size-11" />}
        >
          <Button
            size="sm"
            variant="icon"
            aria-label={m.neu_anmelden_fuer({ name: a().name })}
            title={m.neu_anmelden()}
            disabled={props.gesperrt || beschaeftigt(a())}
            onClick={props.onAnmelden}
          >
            <Icon icon={LogIn} />
          </Button>
        </Show>
        <Button
          size="sm"
          variant="icon"
          aria-label={m.protokoll_fuer({ name: a().name })}
          title={m.protokoll()}
          onClick={props.onProtokoll}
        >
          <Icon icon={History} />
        </Button>
        <Button
          size="sm"
          variant="icon"
          aria-label={m.bearbeiten_fuer({ name: a().name })}
          title={m.bearbeiten()}
          onClick={props.onBearbeiten}
        >
          <Icon icon={Pencil} />
        </Button>
      </div>
    </li>
  );
};

/**
 * Solange ein Abruf läuft, auf dich wartet, das Login-Fenster offen ist oder „Alle abrufen“ läuft: jede Sekunde
 * nachfragen. `an()` schaltet das sofort ein, etwa direkt nach „Abrufen“.
 */
function beobachten(accounts: Accessor<Account[]>, neuLaden: () => void) {
  let laufend = false;
  createEffect(
    () => accounts(),
    (list) => {
      laufend = list.some(beschaeftigt);
    },
  );
  onSettled(() => {
    const timer = setInterval(() => {
      if (laufend || ueberblick().fetchingAll) neuLaden();
    }, 1000);
    return () => clearInterval(timer);
  });
  return {
    an: () => {
      laufend = true;
    },
  };
}

/** Die offene Code-Frage als Dialog; ihre ID hält den Dialog stabil, während die Liste neu lädt */
const CodeAbfrage = (props: {
  accounts: Account[];
  verschoben: ReadonlySet<string>;
  onVerschieben: (promptId: string) => void;
  onBeantwortet: () => void;
}) => {
  const offeneFrage = createMemo(() => {
    const a = props.accounts.find(
      (x) =>
        x.lastRun?.status === "waiting" &&
        x.lastRun.prompt &&
        !props.verschoben.has(x.lastRun.prompt.id),
    );
    return a?.lastRun?.prompt ? `${a.id} ${a.lastRun.id} ${a.lastRun.prompt.id}` : null;
  });
  return (
    <Show when={offeneFrage()} keyed>
      {(schluessel) => {
        const [accountId = "", runId = "", promptId = ""] = schluessel.split(" ");
        const a = props.accounts.find((x) => x.id === accountId);
        return (
          <CodeDialog
            name={a?.name ?? ""}
            runId={runId}
            promptId={promptId}
            label={a?.lastRun?.prompt?.label ?? null}
            onSpaeter={() => props.onVerschieben(promptId)}
            onFertig={() => {
              props.onVerschieben(promptId);
              props.onBeantwortet();
            }}
          />
        );
      }}
    </Show>
  );
};

const KontenListe = (props: {
  accounts: Accessor<Account[]>;
  recipes: Recipe[];
  gesperrt: boolean;
  onSchritt: (a: Account, s: Schritt) => void;
  onProtokoll: (a: Account) => void;
  onBearbeiten: (a: Account) => void;
}) => (
  <Flaeche class="md:grid md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1.6fr)_auto]">
    <div
      aria-hidden="true"
      class="hidden gap-x-6 border-b border-border px-4 py-2 text-meta text-muted-foreground md:col-span-4 md:grid md:grid-cols-subgrid"
    >
      <span>{m.spalte_name()}</span>
      <span>{m.spalte_anmeldung()}</span>
      <span>{m.spalte_letzter_abruf()}</span>
      <span class="text-end">{m.spalte_aktionen()}</span>
    </div>
    <ul
      class="divide-y divide-border md:col-span-4 md:grid md:grid-cols-subgrid"
      aria-label={m.konten_titel()}
    >
      <For each={props.accounts()} keyed={(a) => a.id}>
        {(account) => (
          <KontoZeile
            account={account}
            rezept={props.recipes.find((r) => r.id === account().recipeId)}
            gesperrt={props.gesperrt}
            onSchritt={(s) => props.onSchritt(account(), s)}
            onAnmelden={() => props.onSchritt(account(), "anmelden")}
            onProtokoll={() => props.onProtokoll(account())}
            onBearbeiten={() => props.onBearbeiten(account())}
          />
        )}
      </For>
    </ul>
  </Flaeche>
);
