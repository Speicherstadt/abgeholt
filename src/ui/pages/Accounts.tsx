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
import { type Account, api, formatDateTime, type Recipe } from "../api.ts";
import { Button } from "../components/button.tsx";
import { Icon } from "../components/icon.tsx";
import { takePendingRecipe } from "../navigation.ts";
import { overview, refreshOverview } from "../overview.ts";
import { m } from "../paraglide/messages.js";
import { CodeDialog, LoginState, RunLog, RunSummary } from "./AccountDialogs.tsx";
import { AccountForm } from "./AccountForm.tsx";
import {
  createAction,
  Empty,
  ErrorMessage,
  LoadingText,
  PageHeader,
  Panel,
  RunBadge,
  StatusMessage,
} from "./Shared.tsx";

/** Läuft für das Konto gerade etwas, das ein zweites Abrufen stören würde? */
const isBusy = (a: Account) =>
  a.lastRun?.status === "running" || a.lastRun?.status === "waiting" || a.login?.status === "open";

type Step = "code" | "login" | "retry" | "fetch";

/**
 * Der nächste sinnvolle Schritt für ein Konto. Nach „Anmeldung nötig“ ist das „Anmelden“, außer die Sitzung ist
 * schon neuer als der gescheiterte Abruf: Dann „Erneut abrufen“.
 */
const nextStep = (a: Account, browser: boolean): Step => {
  const run = a.lastRun;
  if (run?.status === "waiting" && run.prompt) return "code";
  if (browser && run?.status === "login_required")
    return a.sessionSavedAt && a.sessionSavedAt > run.startedAt ? "retry" : "login";
  if (browser && !a.sessionSavedAt && !run) return "login";
  if (run?.status === "failed" || run?.status === "login_required") return "retry";
  return "fetch";
};

const STEP_TEXT: Record<Step, () => string> = {
  code: m.code_eingeben,
  login: m.anmelden,
  retry: m.erneut_abrufen,
  fetch: m.abrufen,
};

const STEP_ICON = { code: KeyRound, login: LogIn, retry: RefreshCw, fetch: RefreshCw };

export const Accounts = () => {
  const recipes = createMemo(() => api.recipes());
  const accounts = createMemo(() => api.accounts());
  const pending = takePendingRecipe();
  const [form, setForm] = createSignal<{
    account: Account | null;
    recipeId?: string;
  } | null>(pending ? { account: null, recipeId: pending } : null);
  const [details, setDetails] = createSignal<Account | null>(null);
  const [postponed, setPostponed] = createSignal<ReadonlySet<string>>(new Set());
  const [notice, setNotice] = createSignal<string | null>(null);
  const stepAction = createAction();
  const allAction = createAction();

  const polling = watchAccounts(accounts, () => refresh(accounts));
  const afterAction = () => {
    polling.start();
    refresh(accounts);
    void refreshOverview();
  };

  const runStep = (a: Account, step: Step) => {
    setNotice(null);
    if (step === "code") {
      const id = a.lastRun?.prompt?.id;
      setPostponed((s) => new Set([...s].filter((x) => x !== id)));
      return;
    }
    void stepAction
      .run(() => (step === "login" ? api.startLogin(a.id) : api.startRun(a.id)))
      .then(afterAction);
  };

  const fetchAll = () =>
    allAction.run(async () => {
      const { queued } = await api.startAll();
      setNotice(m.alle_eingereiht({ anzahl: queued }));
      await refreshOverview();
      afterAction();
    });

  return (
    <>
      <PageHeader
        title={m.konten_titel()}
        description={m.konten_intro()}
        actions={
          <>
            <Button
              variant="outline"
              disabled={allAction.running() || overview().fetchingAll}
              onClick={fetchAll}
            >
              <Icon icon={RefreshCw} class={overview().fetchingAll ? "animate-spin" : undefined} />
              {overview().fetchingAll ? m.alle_laufen() : m.alle_abrufen()}
            </Button>
            <Button onClick={() => setForm({ account: null })}>
              <Icon icon={Plus} />
              {m.konto_anlegen()}
            </Button>
          </>
        }
      />
      <ErrorMessage text={stepAction.error() ?? allAction.error()} />
      <StatusMessage text={notice()} />
      <Loading fallback={<LoadingText />}>
        <Show when={accounts().length > 0} fallback={<Empty>{m.konten_leer()}</Empty>}>
          <AccountList
            accounts={accounts}
            recipes={recipes().data}
            locked={stepAction.running()}
            onStep={runStep}
            onShowLog={setDetails}
            onEdit={(account) => setForm({ account })}
          />
        </Show>
        <CodePrompt
          accounts={accounts()}
          postponed={postponed()}
          onPostpone={(id) => setPostponed((s) => new Set([...s, id]))}
          onAnswered={afterAction}
        />
        <Show when={form()}>
          {(f) => (
            <AccountForm
              recipes={recipes().data}
              account={f().account}
              recipeId={f().recipeId}
              onDone={() => {
                setForm(null);
                refresh(accounts);
                void refreshOverview();
              }}
            />
          )}
        </Show>
      </Loading>
      <Show when={details()}>
        {(account) => <RunLog account={account()} onClose={() => setDetails(null)} />}
      </Show>
    </>
  );
};

const AccountRow = (props: {
  account: Accessor<Account>;
  recipe: Recipe | undefined;
  locked: boolean;
  onStep: (s: Step) => void;
  onLogin: () => void;
  onShowLog: () => void;
  onEdit: () => void;
}) => {
  const a = () => props.account();
  const browser = () => props.recipe?.kind === "browser";
  const step = () => nextStep(a(), browser());
  return (
    <li class="grid gap-x-6 gap-y-2 px-4 py-3 md:col-span-4 md:grid-cols-subgrid md:items-center">
      <div class="flex min-w-0 flex-col">
        <span class="truncate font-medium">{a().name}</span>
        <span class="truncate text-meta text-muted-foreground">
          {props.recipe?.name ?? a().recipeId} ·{" "}
          {props.recipe?.kind === "api" ? m.art_api() : m.art_browser()}
        </span>
      </div>
      <div class="min-w-0">
        <LoginState account={a()} browser={browser()} />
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
                  {formatDateTime(run().startedAt)}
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
          aria-label={m.schritt_fuer({ schritt: STEP_TEXT[step()](), name: a().name })}
          title={STEP_TEXT[step()]()}
          class={
            step() === "fetch"
              ? undefined
              : "bg-warning-surface text-warning hover:bg-warning-surface hover:opacity-80"
          }
          disabled={props.locked || (step() !== "code" && isBusy(a()))}
          onClick={() => props.onStep(step())}
        >
          <Icon
            icon={STEP_ICON[step()]}
            class={a().lastRun?.status === "running" ? "animate-spin" : undefined}
          />
        </Button>
        <Show
          when={browser() && step() !== "login"}
          fallback={<span aria-hidden="true" class="size-8 max-md:size-11" />}
        >
          <Button
            size="sm"
            variant="icon"
            aria-label={m.neu_anmelden_fuer({ name: a().name })}
            title={m.neu_anmelden()}
            disabled={props.locked || isBusy(a())}
            onClick={props.onLogin}
          >
            <Icon icon={LogIn} />
          </Button>
        </Show>
        <Button
          size="sm"
          variant="icon"
          aria-label={m.protokoll_fuer({ name: a().name })}
          title={m.protokoll()}
          onClick={props.onShowLog}
        >
          <Icon icon={History} />
        </Button>
        <Button
          size="sm"
          variant="icon"
          aria-label={m.bearbeiten_fuer({ name: a().name })}
          title={m.bearbeiten()}
          onClick={props.onEdit}
        >
          <Icon icon={Pencil} />
        </Button>
      </div>
    </li>
  );
};

/**
 * Solange ein Abruf läuft, auf dich wartet, das Login-Fenster offen ist oder „Alle abrufen“ läuft: jede Sekunde
 * nachfragen. `start()` schaltet das sofort ein, etwa direkt nach „Abrufen“.
 */
function watchAccounts(accounts: Accessor<Account[]>, reload: () => void) {
  let active = false;
  createEffect(
    () => accounts(),
    (list) => {
      active = list.some(isBusy);
    },
  );
  onSettled(() => {
    const timer = setInterval(() => {
      if (active || overview().fetchingAll) reload();
    }, 1000);
    return () => clearInterval(timer);
  });
  return {
    start: () => {
      active = true;
    },
  };
}

/** Die offene Code-Frage als Dialog; ihre ID hält den Dialog stabil, während die Liste neu lädt */
const CodePrompt = (props: {
  accounts: Account[];
  postponed: ReadonlySet<string>;
  onPostpone: (promptId: string) => void;
  onAnswered: () => void;
}) => {
  const openPrompt = createMemo(() => {
    const a = props.accounts.find(
      (x) =>
        x.lastRun?.status === "waiting" &&
        x.lastRun.prompt &&
        !props.postponed.has(x.lastRun.prompt.id),
    );
    return a?.lastRun?.prompt ? `${a.id} ${a.lastRun.id} ${a.lastRun.prompt.id}` : null;
  });
  return (
    <Show when={openPrompt()} keyed>
      {(key) => {
        const [accountId = "", runId = "", promptId = ""] = key.split(" ");
        const a = props.accounts.find((x) => x.id === accountId);
        return (
          <CodeDialog
            name={a?.name ?? ""}
            runId={runId}
            promptId={promptId}
            label={a?.lastRun?.prompt?.label ?? null}
            onLater={() => props.onPostpone(promptId)}
            onDone={() => {
              props.onPostpone(promptId);
              props.onAnswered();
            }}
          />
        );
      }}
    </Show>
  );
};

const AccountList = (props: {
  accounts: Accessor<Account[]>;
  recipes: Recipe[];
  locked: boolean;
  onStep: (a: Account, s: Step) => void;
  onShowLog: (a: Account) => void;
  onEdit: (a: Account) => void;
}) => (
  <Panel class="md:grid md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1.6fr)_auto]">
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
          <AccountRow
            account={account}
            recipe={props.recipes.find((r) => r.id === account().recipeId)}
            locked={props.locked}
            onStep={(s) => props.onStep(account(), s)}
            onLogin={() => props.onStep(account(), "login")}
            onShowLog={() => props.onShowLog(account())}
            onEdit={() => props.onEdit(account())}
          />
        )}
      </For>
    </ul>
  </Panel>
);
