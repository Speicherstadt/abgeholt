import { Plus, RefreshCw } from "lucide";
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  Errored,
  For,
  Loading,
  onSettled,
  refresh,
  Show,
} from "solid-js";
import { accountOrder } from "../account-order.ts";
import { type Account, api, type Recipe } from "../api.ts";
import { Button } from "../components/button.tsx";
import { Icon } from "../components/icon.tsx";
import { takePendingRecipe } from "../navigation.ts";
import { overview, refreshOverview } from "../overview.ts";
import { m } from "../paraglide/messages.js";
import { CodeDialog, createForgetSession, RunLog } from "./AccountDialogs.tsx";
import { AccountForm } from "./AccountForm.tsx";
import { AccountList, accountRowId, isBusy } from "./AccountList.tsx";
import { AccountsEmpty } from "./AccountsEmpty.tsx";
import { createAccountTargets } from "./AccountTargets.tsx";
import { DailyOffer } from "./DailyOffer.tsx";
import type { Step } from "./next-step.ts";
import {
  createAction,
  ErrorMessage,
  LoadingArea,
  LoadingText,
  PageHeader,
  StatusMessage,
} from "./Shared.tsx";

type AccountFormState = { account: Account | null; recipeId?: string };

export const Accounts = () => {
  const recipes = createMemo(() => api.recipes());
  const accounts = createMemo<Account[]>(keepOnError(api.accounts));
  const order = createMemo<string[]>((previous) =>
    accountOrder(accounts(), previous, recipes().data),
  );
  const sorted = () => order().flatMap((id) => accounts().find((a) => a.id === id) ?? []);
  const targets = createMemo(() => api.webhooks().then((r) => r.data));
  // Ein Haken an einem Ziel kann die Frage nach dem ersten Abruf (#84) erscheinen oder verschwinden lassen
  const accountTargets = createAccountTargets({
    accounts,
    targets,
    onSaved: () => {
      void refreshOverview();
      return Promise.all([refresh(targets), refresh(accounts)]);
    },
  });
  const [form, setForm] = createSignal<AccountFormState | null>(null);
  // Erst nach dem Aufbau: Das Abholen schreibt ein Signal, im Komponentenrumpf wirft das (Entwicklungsmodus)
  onSettled(() => {
    const recipeId = takePendingRecipe();
    if (recipeId) setForm({ account: null, recipeId });
  });
  const [details, setDetails] = createSignal<Account | null>(null);
  const [postponed, setPostponed] = createSignal<ReadonlySet<string>>(new Set());
  const [notice, setNotice] = createSignal<string | null>(null);
  const stepAction = createAction();

  const polling = watchAccounts(accounts, () => refresh(accounts));
  const afterAction = () => {
    polling.start();
    refresh(accounts);
    void refreshOverview();
  };

  /**
   * Rückmeldung der Seite. `null` am Anfang jeder Aktion löst alles Bisherige ab, auch Fehler anderer Aktionen. Ein
   * Erfolg löscht keinen Fehler: Er kann zu einer Aktion gehören, die später begann.
   */
  const announce = (text: string | null) => {
    setNotice(text);
    if (text !== null) return;
    for (const action of actions) action.setError(null);
  };
  const fetchAll = createFetchAll(announce, afterAction);
  const actions = [stepAction, fetchAll, accountTargets];
  /** Öffnet etwas, das danach speichert: auch das ist der Anfang einer Aktion */
  const opening = (open: () => void) => {
    announce(null);
    open();
  };

  const runStep = startStep(stepAction, announce, afterAction, (promptId) =>
    setPostponed((s) => new Set([...s].filter((x) => x !== promptId))),
  );

  const release = answerQuestion(stepAction, announce, () => {
    afterAction();
    refresh(targets);
  });

  const forgetSession = createForgetSession(announce, afterAction);

  return (
    <>
      <AccountsHeader
        locked={fetchAll.running()}
        hasAccounts={accounts().length > 0}
        onFetchAll={fetchAll.start}
        onAdd={() => opening(() => setForm({ account: null }))}
      />
      <ActionErrors of={actions} />
      <StatusMessage text={notice()} reserve />
      <LoadingArea fallback={<LoadingText />}>
        <Show when={accounts().length > 0} fallback={<AccountsEmpty />}>
          <AccountList
            accounts={sorted}
            recipes={recipes().data}
            targets={targets()}
            locked={stepAction.running()}
            onStep={runStep}
            onForgetSession={forgetSession.ask}
            onShowLog={setDetails}
            onEdit={(account) => opening(() => setForm({ account }))}
            onEditTargets={(account) => opening(() => accountTargets.open(account.id))}
            onRelease={release}
          />
        </Show>
        <DailyOffer
          accounts={accounts()}
          recipes={recipes().data}
          action={stepAction}
          onNotice={announce}
        />
        <accountTargets.Dialogs />
        <forgetSession.Dialog />
        <CodePrompt
          accounts={accounts()}
          postponed={postponed()}
          onPostpone={(id) => setPostponed((s) => new Set([...s, id]))}
          onSend={() => announce(null)}
          onAnswered={afterAction}
        />
        <FormDialog
          form={form()}
          recipes={recipes().data}
          onDone={() => {
            setForm(null);
            refresh(accounts);
            // Ein neues oder gelöschtes Konto ändert die Auswahl der Ziele
            refresh(targets);
            void refreshOverview();
          }}
        />
      </LoadingArea>
      <Show when={details()}>
        {(account) => <RunLog account={account()} onClose={() => setDetails(null)} />}
      </Show>
    </>
  );
};

/** Je Aktion eine Zeile: Sie können gleichzeitig laufen, und kein Fehler soll den anderen verdecken */
const ActionErrors = (props: { of: { error: () => string | null }[] }) => (
  <For each={props.of}>{(action) => <ErrorMessage text={action.error()} />}</For>
);

/** „Konto anlegen“ oder „Konto bearbeiten“, solange eins offen ist */
const FormDialog = (props: {
  form: AccountFormState | null;
  recipes: Recipe[];
  onDone: () => void;
}) => (
  <Show when={props.form}>
    {(f) => (
      <AccountForm
        recipes={props.recipes}
        account={f().account}
        recipeId={f().recipeId}
        onDone={props.onDone}
      />
    )}
  </Show>
);

const AccountsHeader = (props: {
  locked: boolean;
  hasAccounts: boolean;
  onFetchAll: () => void;
  onAdd: () => void;
}) => (
  <PageHeader
    title={m.accounts_title()}
    description={m.accounts_intro()}
    actions={
      <>
        {/* Ohne Konto gibt es nichts abzurufen. Die Konten laden eigenständig, der Kopf steht sofort */}
        <Errored fallback={null}>
          <Loading fallback={null}>
            <Show when={props.hasAccounts}>
              <Button
                variant="outline"
                class="min-w-40"
                locked={props.locked || overview().fetchingAll}
                onClick={props.onFetchAll}
              >
                <Icon
                  icon={RefreshCw}
                  class={overview().fetchingAll ? "animate-spin" : undefined}
                />
                {overview().fetchingAll ? m.fetch_all_running() : m.fetch_all()}
              </Button>
            </Show>
          </Loading>
        </Errored>
        <Button onClick={props.onAdd}>
          <Icon icon={Plus} />
          {m.account_add()}
        </Button>
      </>
    }
  />
);

/** Der nächste Schritt eines Kontos: Code-Frage wieder öffnen, Login-Fenster oder Abruf starten */
function startStep(
  action: ReturnType<typeof createAction>,
  announce: (text: string | null) => void,
  done: () => void,
  reopenPrompt: (promptId: string | undefined) => void,
) {
  return (a: Account, step: Step) => {
    announce(null);
    if (step === "code") {
      reopenPrompt(a.lastRun?.prompt?.id);
      return;
    }
    void action
      .run(() => (step === "login" ? api.startLogin(a.id) : api.startRun(a.id)))
      .then((ok) => {
        if (ok && step !== "login") announce(m.fetch_started({ name: a.name }));
        done();
      });
  };
}

/** „Alle abrufen“: reiht die Konten ein und sagt in der Live-Region, wie viele es sind */
function createFetchAll(announce: (text: string | null) => void, done: () => void) {
  const action = createAction();
  return {
    running: action.running,
    error: action.error,
    setError: action.setError,
    start: () => {
      announce(null);
      return action.run(async () => {
        const { queued } = await api.startAll();
        announce(m.fetch_all_queued({ count: queued }));
        await refreshOverview();
        done();
      });
    },
  };
}

/**
 * Antwort auf die Frage eines neuen Kontos (#84). Die Fläche verschwindet samt dem gedrückten Knopf: Der Fokus geht
 * auf die Zeile des Kontos, die Rückmeldung in die Live-Region (ein Fehler in die Fehlermeldung darüber).
 */
function answerQuestion(
  action: ReturnType<typeof createAction>,
  announce: (text: string | null) => void,
  done: () => void,
) {
  return (a: Account, send: boolean) => {
    announce(null);
    // Die Zahl der Ziele kommt aus der Antwort, nicht aus der angezeigten (vielleicht veralteten) Frage
    let count = 0;
    void action
      .run(async () => {
        count = (await api.releaseAccount(a.id, send)).targets.length;
      })
      .then((ok) => {
        // Auch nach einem Fehler neu laden: Bei 409 wurde die Frage anderswo beantwortet und verschwindet; die
        // Meldung bleibt stehen
        if (ok)
          announce(send ? m.held_sent({ name: a.name, count }) : m.held_kept({ name: a.name }));
        document.getElementById(accountRowId(a.id))?.focus();
        done();
      });
  };
}

/**
 * Scheitert ein Nachladen, bleibt der letzte Stand: Sonst nähme die Fehlergrenze die Seite samt offenen Dialogen und
 * Eingaben weg. Nur das erste Laden zeigt den Fehler.
 */
function keepOnError<T>(load: () => Promise<T>) {
  return (previous: T | undefined) =>
    load().catch((error: unknown) => {
      if (previous === undefined) throw error;
      return previous;
    });
}

/** So oft fragt die offene Liste ohne laufenden Abruf nach: Zeitplan, API und MCP starten auch von sich aus */
const IDLE_POLL_MS = 5000;

/**
 * Solange ein Abruf läuft, auf dich wartet, das Login-Fenster offen ist oder „Alle abrufen“ läuft: jede Sekunde
 * nachfragen, sonst alle paar Sekunden. `start()` schaltet das schnelle sofort ein, etwa direkt nach „Abrufen“.
 */
function watchAccounts(accounts: Accessor<Account[]>, reload: () => void) {
  let active = false;
  createEffect(
    () => accounts(),
    (list) => {
      active = list.some(isBusy);
    },
  );
  const busy = () => active || overview().fetchingAll;
  onSettled(() => {
    const fast = setInterval(() => {
      if (busy()) reload();
    }, 1000);
    const idle = setInterval(() => {
      if (!busy()) reload();
    }, IDLE_POLL_MS);
    return () => {
      clearInterval(fast);
      clearInterval(idle);
    };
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
  onSend: () => void;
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
            onSend={props.onSend}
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
