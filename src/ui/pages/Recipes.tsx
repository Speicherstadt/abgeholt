/**
 * Rezepte als Katalog: suchen, nach Art filtern, Details mit README, gleich ein Konto anlegen. Fehlt ein Portal, führt
 * „Rezept erstellen“ durch den Weg mit dem eigenen Agenten (MCP).
 */
import type { JSX } from "@solidjs/web";
import { Code, Globe, Plug, Plus, Search, Sparkles, Trash2, Wrench } from "lucide";
import { createMemo, createSignal, For, Loading, Show } from "solid-js";
import { api, type Recipe } from "../api.ts";
import { hue, matches, shortDescription } from "../catalog.ts";
import { Badge } from "../components/badge.tsx";
import { Button } from "../components/button.tsx";
import { cn } from "../components/cn.ts";
import { Dialog } from "../components/dialog.tsx";
import { Icon } from "../components/icon.tsx";
import { Input } from "../components/input.tsx";
import { createAccountFor, goTo } from "../navigation.ts";
import { m } from "../paraglide/messages.js";
import { Markdown } from "./Markdown.tsx";
import {
  ConfirmDialog,
  CopyField,
  createAction,
  ErrorMessage,
  LoadingText,
  PageHeader,
} from "./Shared.tsx";
import { Submission } from "./Submission.tsx";

type Filter = "all" | "used" | "own" | "browser" | "api";

const FILTERS: { value: Filter; name: () => string }[] = [
  { value: "all", name: m.filter_alle },
  { value: "used", name: m.filter_genutzt },
  { value: "own", name: m.filter_eigene },
  { value: "browser", name: m.art_browser },
  { value: "api", name: m.art_api },
];

// i18n-ignore: Adresse des Repos
const SOURCE_URL = "https://github.com/Speicherstadt/abgeholt/tree/main/recipes/";

export const Recipes = () => {
  const recipes = createMemo(() => api.recipes());
  const accounts = createMemo(() => api.accounts());
  const [query, setQuery] = createSignal("");
  const [filter, setFilter] = createSignal<Filter>("all");
  const [openRecipe, setOpenRecipe] = createSignal<Recipe | null>(null);
  const [createFor, setCreateFor] = createSignal<string | null>(null);

  const accountCount = (id: string) => accounts().filter((a) => a.recipeId === id).length;
  const filtered = () =>
    recipes()
      .data.filter((r) => matches(r, query()))
      .filter((r) =>
        filter() === "used"
          ? accountCount(r.id) > 0
          : filter() === "own"
            ? r.herkunft === "eigen"
            : filter() === "all"
              ? true
              : r.kind === filter(),
      )
      .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <PageHeader
        title={m.rezepte_titel()}
        description={m.rezepte_intro()}
        actions={
          <Button onClick={() => setCreateFor(query())}>
            <Icon icon={Plus} />
            {m.rezept_erstellen()}
          </Button>
        }
      />
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label class="relative flex-1">
          <span class="sr-only">{m.katalog_suche()}</span>
          <Icon
            icon={Search}
            class="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="search"
            value={query()}
            placeholder={m.katalog_suche_platzhalter()}
            onInput={(e) => setQuery(e.currentTarget.value)}
            class="h-9 w-full min-w-0 rounded-md border border-control-border bg-background ps-9 pe-3 outline-hidden focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-foreground max-md:h-11"
          />
        </label>
        <fieldset
          aria-label={m.katalog_filter()}
          class="grid grid-cols-5 gap-0.5 rounded-md border border-border bg-background p-0.5"
        >
          <For each={FILTERS}>
            {(f) => (
              <button
                type="button"
                aria-pressed={filter() === f.value ? "true" : "false"}
                onClick={() => setFilter(f.value)}
                class={cn(
                  "h-7 whitespace-nowrap rounded-sm px-3 text-meta transition-colors focus-visible:outline-2 focus-visible:outline-foreground max-md:h-10",
                  filter() === f.value
                    ? "bg-accent text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {f.name()}
              </button>
            )}
          </For>
        </fieldset>
      </div>
      <Loading fallback={<LoadingText />}>
        <For each={recipes().errors}>
          {(e) => <ErrorMessage text={m.rezept_nicht_geladen({ id: e.id, meldung: e.message })} />}
        </For>
        <Show when={filtered().length === 0 && query().trim()}>
          <p class="text-muted-foreground" role="status">
            {m.katalog_keine_treffer({ suche: query().trim() })}
          </p>
        </Show>
        <ul class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <For each={filtered()}>
            {(recipe) => (
              <li>
                <Card
                  recipe={recipe}
                  accountCount={accountCount(recipe.id)}
                  onOpen={() => setOpenRecipe(recipe)}
                />
              </li>
            )}
          </For>
          <li>
            <button
              type="button"
              onClick={() => setCreateFor(query())}
              class="flex h-full min-h-32 w-full flex-col items-start justify-center gap-1.5 rounded-lg border border-dashed border-border p-4 text-start transition-colors hover:border-foreground/30 hover:bg-accent/50 focus-visible:outline-2 focus-visible:outline-foreground"
            >
              <span class="flex items-center gap-2 font-semibold">
                <Icon icon={Sparkles} />
                {m.katalog_fehlt_titel()}
              </span>
              <span class="text-muted-foreground">{m.katalog_fehlt_text()}</span>
            </button>
          </li>
        </ul>
      </Loading>
      <Show when={openRecipe()}>
        {(r) => (
          <Details
            recipe={r()}
            accountCount={accountCount(r().id)}
            onClose={() => setOpenRecipe(null)}
          />
        )}
      </Show>
      <Show when={createFor() !== null}>
        <CreateRecipe portal={createFor() ?? ""} onClose={() => setCreateFor(null)} />
      </Show>
    </>
  );
};

/** Kachel mit dem Anfangsbuchstaben, in einem Farbton je Rezept */
const Tile = (props: { recipe: Recipe; large?: boolean }) => (
  <span
    aria-hidden="true"
    style={{
      "background-color": `oklch(var(--kachel-grund) ${hue(props.recipe.id)})`,
      color: `oklch(var(--kachel-schrift) ${hue(props.recipe.id)})`,
    }}
    class={cn(
      "flex shrink-0 items-center justify-center rounded-lg font-semibold",
      props.large ? "size-12 text-marke" : "size-10 text-titel",
    )}
  >
    {props.recipe.name.slice(0, 1).toUpperCase()}
  </span>
);

const RecipeBadges = (props: { recipe: Recipe; accountCount: number; full?: boolean }) => (
  <span class="flex flex-wrap items-center gap-1.5">
    <Badge>
      <Icon icon={props.recipe.kind === "api" ? Plug : Globe} size={12} />
      {props.recipe.kind === "api" ? m.art_api() : m.art_browser()}
    </Badge>
    <Show when={props.recipe.herkunft === "eigen"}>
      <Badge tone="warning">
        <Icon icon={Wrench} size={12} />
        {m.katalog_eigen()}
      </Badge>
    </Show>
    <Show when={props.accountCount > 0}>
      <Badge tone="success">{m.filter_genutzt()}</Badge>
    </Show>
    <Show when={props.full && props.recipe.autoLogin}>
      <Badge>{m.katalog_auto_login()}</Badge>
    </Show>
  </span>
);

const Card = (props: { recipe: Recipe; accountCount: number; onOpen: () => void }) => (
  <button
    type="button"
    onClick={props.onOpen}
    class="flex h-full w-full flex-col gap-3 rounded-lg border border-border p-4 text-start transition-colors hover:border-foreground/30 hover:bg-accent/50 focus-visible:outline-2 focus-visible:outline-foreground"
  >
    <span class="flex items-start gap-3">
      <Tile recipe={props.recipe} />
      <span class="flex min-w-0 flex-1 flex-col gap-1">
        <span class="truncate font-semibold text-titel">{props.recipe.name}</span>
        <RecipeBadges recipe={props.recipe} accountCount={props.accountCount} />
      </span>
    </span>
    <span class="line-clamp-2 text-muted-foreground">{shortDescription(props.recipe.readme)}</span>
  </button>
);

const Details = (props: { recipe: Recipe; accountCount: number; onClose: () => void }) => {
  const isOwn = () => props.recipe.herkunft === "eigen";
  const [source, setSource] = createSignal<string | null>(null);
  const [confirmDelete, setConfirmDelete] = createSignal(false);
  const sourceAction = createAction();
  return (
    <Dialog
      open
      width="wide"
      title={props.recipe.name}
      onClose={props.onClose}
      actions={
        <>
          <Show
            when={isOwn()}
            fallback={
              <a
                class="me-auto self-center text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                href={`${SOURCE_URL}${props.recipe.id}`}
                target="_blank"
                rel="noopener"
              >
                {m.katalog_quelltext()}
              </a>
            }
          >
            <div class="me-auto flex gap-2">
              <Button
                variant="outline"
                disabled={sourceAction.running()}
                onClick={() =>
                  void sourceAction.run(async () =>
                    setSource(source() ? null : (await api.recipeSource(props.recipe.id)).quelle),
                  )
                }
              >
                <Icon icon={Code} />
                {source() ? m.katalog_quelltext_aus() : m.katalog_quelltext()}
              </Button>
              <Button variant="outline" onClick={() => setConfirmDelete(true)}>
                <Icon icon={Trash2} />
                {m.loeschen()}
              </Button>
            </div>
          </Show>
          <Button variant="outline" onClick={props.onClose}>
            {m.schliessen()}
          </Button>
          <Button onClick={() => createAccountFor(props.recipe.id)}>
            <Icon icon={Plus} />
            {m.konto_anlegen()}
          </Button>
        </>
      }
    >
      <div class="flex flex-col gap-4">
        <div class="flex items-center gap-3">
          <Tile recipe={props.recipe} large />
          <div class="flex min-w-0 flex-col gap-1">
            <RecipeBadges recipe={props.recipe} accountCount={props.accountCount} full />
            <span class="font-mono text-meta text-muted-foreground" translate="no">
              {props.recipe.id} · v{props.recipe.version}
            </span>
          </div>
        </div>
        <Show when={isOwn()}>
          <p class="rounded-md bg-warning-surface px-3 py-2 text-warning">
            {m.katalog_eigen_hinweis()}
          </p>
        </Show>
        <ErrorMessage text={sourceAction.error()} />
        <Show when={isOwn()}>
          <Submission id={props.recipe.id} />
        </Show>
        <Show when={props.recipe.hosts.length > 0}>
          <p class="text-meta text-muted-foreground">
            {m.katalog_hosts()}{" "}
            <span class="font-mono" translate="no">
              {props.recipe.hosts.join(", ")}
            </span>
          </p>
        </Show>
        <Show
          when={source()}
          fallback={
            <Show when={props.recipe.readme}>{(readme) => <Markdown text={readme()} />}</Show>
          }
        >
          {(q) => (
            <pre
              class="max-h-[60dvh] overflow-auto rounded-md bg-muted p-3 font-mono text-meta"
              translate="no"
            >
              {q()}
            </pre>
          )}
        </Show>
      </div>
      <Show when={confirmDelete()}>
        <ConfirmDialog
          title={m.katalog_loeschen_titel({ name: props.recipe.name })}
          text={m.katalog_loeschen_text()}
          confirmLabel={m.loeschen()}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={async () => {
            await api.deleteRecipe(props.recipe.id);
            location.reload();
          }}
        />
      </Show>
    </Dialog>
  );
};

/** Der Weg zum eigenen Rezept: Agent verbinden, Auftrag geben, im Fenster anmelden */
const CreateRecipe = (props: { portal: string; onClose: () => void }) => {
  const [portal, setPortal] = createSignal(props.portal);
  const [copied, setCopied] = createSignal(false);
  const task = () => m.erstellen_auftrag({ portal: portal().trim() || m.erstellen_portal_leer() });
  return (
    <Dialog
      open
      title={m.erstellen_titel()}
      onClose={props.onClose}
      actions={
        <Button variant="outline" onClick={props.onClose}>
          {m.schliessen()}
        </Button>
      }
    >
      <ol class="flex flex-col gap-5">
        <Step number={1}>
          <span>{m.erstellen_schritt_1()}</span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              props.onClose();
              goTo("einstellungen", "ki");
            }}
          >
            {m.erstellen_zugang()}
          </Button>
        </Step>
        <Step number={2}>
          <Input
            class="w-full"
            label={m.erstellen_portal()}
            hint={m.erstellen_portal_hinweis()}
            value={portal()}
            spellcheck={false}
            autocapitalize="off"
            onInput={(e) => {
              setPortal(e.currentTarget.value);
              setCopied(false);
            }}
          />
          <CopyField
            label={m.erstellen_schritt_2()}
            text={task()}
            prose
            copied={copied()}
            onCopy={() => void navigator.clipboard.writeText(task()).then(() => setCopied(true))}
          />
        </Step>
        <Step number={3}>{m.erstellen_schritt_3()}</Step>
        <Step number={4}>{m.erstellen_schritt_4()}</Step>
      </ol>
    </Dialog>
  );
};

const Step = (props: { number: number; children: JSX.Element }) => (
  <li class="flex gap-3">
    <span
      aria-hidden="true"
      class="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent font-semibold text-meta tabular-nums"
    >
      {props.number}
    </span>
    <div class="flex min-w-0 flex-1 flex-col items-start gap-3 pt-0.5">{props.children}</div>
  </li>
);
