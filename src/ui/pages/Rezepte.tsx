/**
 * Rezepte als Katalog: suchen, nach Art filtern, Details mit README, gleich ein Konto anlegen. Fehlt ein Portal, führt
 * „Rezept erstellen“ durch den Weg mit dem eigenen Agenten (MCP).
 */
import type { JSX } from "@solidjs/web";
import { Globe, Plug, Plus, Search, Sparkles } from "lucide";
import { createMemo, createSignal, For, Loading, Show } from "solid-js";
import { api, type Recipe } from "../api.ts";
import { Badge } from "../components/badge.tsx";
import { Button } from "../components/button.tsx";
import { cn } from "../components/cn.ts";
import { Dialog } from "../components/dialog.tsx";
import { Icon } from "../components/icon.tsx";
import { Input } from "../components/input.tsx";
import { farbton, kurzbeschreibung, passt } from "../katalog.ts";
import { geheZu, kontoAnlegenFuer } from "../navigation.ts";
import { m } from "../paraglide/messages.js";
import { Markdown } from "./Markdown.tsx";
import { Fehler, Kopf, Kopierfeld, Laedt } from "./Teile.tsx";

type Filter = "alle" | "genutzt" | "browser" | "api";

const FILTER: { wert: Filter; name: () => string }[] = [
  { wert: "alle", name: m.filter_alle },
  { wert: "genutzt", name: m.filter_genutzt },
  { wert: "browser", name: m.art_browser },
  { wert: "api", name: m.art_api },
];

// i18n-ignore: Adresse des Repos
const QUELLTEXT = "https://github.com/Speicherstadt/abgeholt/tree/main/recipes/";

export const Rezepte = () => {
  const recipes = createMemo(() => api.recipes());
  const accounts = createMemo(() => api.accounts());
  const [suche, setSuche] = createSignal("");
  const [filter, setFilter] = createSignal<Filter>("alle");
  const [offen, setOffen] = createSignal<Recipe | null>(null);
  const [erstellen, setErstellen] = createSignal<string | null>(null);

  const konten = (id: string) => accounts().filter((a) => a.recipeId === id).length;
  const treffer = () =>
    recipes()
      .data.filter((r) => passt(r, suche()))
      .filter((r) =>
        filter() === "genutzt"
          ? konten(r.id) > 0
          : filter() === "alle"
            ? true
            : r.kind === filter(),
      )
      .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <Kopf
        titel={m.rezepte_titel()}
        beschreibung={m.rezepte_intro()}
        aktionen={
          <Button onClick={() => setErstellen(suche())}>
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
            value={suche()}
            placeholder={m.katalog_suche_platzhalter()}
            onInput={(e) => setSuche(e.currentTarget.value)}
            class="h-9 w-full min-w-0 rounded-md border border-control-border bg-background ps-9 pe-3 outline-hidden focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-foreground max-md:h-11"
          />
        </label>
        <fieldset
          aria-label={m.katalog_filter()}
          class="grid grid-cols-4 gap-0.5 rounded-md border border-border bg-background p-0.5"
        >
          <For each={FILTER}>
            {(f) => (
              <button
                type="button"
                aria-pressed={filter() === f.wert ? "true" : "false"}
                onClick={() => setFilter(f.wert)}
                class={cn(
                  "h-7 whitespace-nowrap rounded-sm px-3 text-meta transition-colors focus-visible:outline-2 focus-visible:outline-foreground max-md:h-10",
                  filter() === f.wert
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
      <Loading fallback={<Laedt />}>
        <For each={recipes().errors}>
          {(e) => <Fehler text={m.rezept_nicht_geladen({ id: e.id, meldung: e.message })} />}
        </For>
        <Show when={treffer().length === 0 && suche().trim()}>
          <p class="text-muted-foreground" role="status">
            {m.katalog_keine_treffer({ suche: suche().trim() })}
          </p>
        </Show>
        <ul class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <For each={treffer()}>
            {(recipe) => (
              <li>
                <Karte
                  recipe={recipe}
                  konten={konten(recipe.id)}
                  onOeffnen={() => setOffen(recipe)}
                />
              </li>
            )}
          </For>
          <li>
            <button
              type="button"
              onClick={() => setErstellen(suche())}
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
      <Show when={offen()}>
        {(r) => (
          <Details recipe={r()} konten={konten(r().id)} onSchliessen={() => setOffen(null)} />
        )}
      </Show>
      <Show when={erstellen() !== null}>
        <Erstellen portal={erstellen() ?? ""} onSchliessen={() => setErstellen(null)} />
      </Show>
    </>
  );
};

/** Kachel mit dem Anfangsbuchstaben, in einem Farbton je Rezept */
const Kachel = (props: { recipe: Recipe; gross?: boolean }) => (
  <span
    aria-hidden="true"
    style={{
      "background-color": `oklch(var(--kachel-grund) ${farbton(props.recipe.id)})`,
      color: `oklch(var(--kachel-schrift) ${farbton(props.recipe.id)})`,
    }}
    class={cn(
      "flex shrink-0 items-center justify-center rounded-lg font-semibold",
      props.gross ? "size-12 text-marke" : "size-10 text-titel",
    )}
  >
    {props.recipe.name.slice(0, 1).toUpperCase()}
  </span>
);

const Merkmale = (props: { recipe: Recipe; konten: number; alle?: boolean }) => (
  <span class="flex flex-wrap items-center gap-1.5">
    <Badge>
      <Icon icon={props.recipe.kind === "api" ? Plug : Globe} size={12} />
      {props.recipe.kind === "api" ? m.art_api() : m.art_browser()}
    </Badge>
    <Show when={props.konten > 0}>
      <Badge ton="success">{m.filter_genutzt()}</Badge>
    </Show>
    <Show when={props.alle && props.recipe.autoLogin}>
      <Badge>{m.katalog_auto_login()}</Badge>
    </Show>
  </span>
);

const Karte = (props: { recipe: Recipe; konten: number; onOeffnen: () => void }) => (
  <button
    type="button"
    onClick={props.onOeffnen}
    class="flex h-full w-full flex-col gap-3 rounded-lg border border-border p-4 text-start transition-colors hover:border-foreground/30 hover:bg-accent/50 focus-visible:outline-2 focus-visible:outline-foreground"
  >
    <span class="flex items-start gap-3">
      <Kachel recipe={props.recipe} />
      <span class="flex min-w-0 flex-1 flex-col gap-1">
        <span class="truncate font-semibold text-titel">{props.recipe.name}</span>
        <Merkmale recipe={props.recipe} konten={props.konten} />
      </span>
    </span>
    <span class="line-clamp-2 text-muted-foreground">{kurzbeschreibung(props.recipe.readme)}</span>
  </button>
);

const Details = (props: { recipe: Recipe; konten: number; onSchliessen: () => void }) => {
  return (
    <Dialog
      offen
      breite="breit"
      titel={props.recipe.name}
      onSchliessen={props.onSchliessen}
      aktionen={
        <>
          <a
            class="me-auto self-center text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            href={`${QUELLTEXT}${props.recipe.id}`}
            target="_blank"
            rel="noopener"
          >
            {m.katalog_quelltext()}
          </a>
          <Button variant="outline" onClick={props.onSchliessen}>
            {m.schliessen()}
          </Button>
          <Button onClick={() => kontoAnlegenFuer(props.recipe.id)}>
            <Icon icon={Plus} />
            {m.konto_anlegen()}
          </Button>
        </>
      }
    >
      <div class="flex flex-col gap-4">
        <div class="flex items-center gap-3">
          <Kachel recipe={props.recipe} gross />
          <div class="flex min-w-0 flex-col gap-1">
            <Merkmale recipe={props.recipe} konten={props.konten} alle />
            <span class="font-mono text-meta text-muted-foreground" translate="no">
              {props.recipe.id} · v{props.recipe.version}
            </span>
          </div>
        </div>
        <Show when={props.recipe.readme}>{(readme) => <Markdown text={readme()} />}</Show>
      </div>
    </Dialog>
  );
};

/** Der Weg zum eigenen Rezept: Agent verbinden, Auftrag geben, im Fenster anmelden */
const Erstellen = (props: { portal: string; onSchliessen: () => void }) => {
  const [portal, setPortal] = createSignal(props.portal);
  const [kopiert, setKopiert] = createSignal(false);
  const auftrag = () =>
    m.erstellen_auftrag({ portal: portal().trim() || m.erstellen_portal_leer() });
  return (
    <Dialog
      offen
      titel={m.erstellen_titel()}
      onSchliessen={props.onSchliessen}
      aktionen={
        <Button variant="outline" onClick={props.onSchliessen}>
          {m.schliessen()}
        </Button>
      }
    >
      <ol class="flex flex-col gap-5">
        <Schritt nummer={1}>
          <span>{m.erstellen_schritt_1()}</span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              props.onSchliessen();
              geheZu("einstellungen");
            }}
          >
            {m.erstellen_zugang()}
          </Button>
        </Schritt>
        <Schritt nummer={2}>
          <Input
            class="w-full"
            label={m.erstellen_portal()}
            hinweis={m.erstellen_portal_hinweis()}
            value={portal()}
            spellcheck={false}
            autocapitalize="off"
            onInput={(e) => {
              setPortal(e.currentTarget.value);
              setKopiert(false);
            }}
          />
          <Kopierfeld
            label={m.erstellen_schritt_2()}
            text={auftrag()}
            fliesstext
            kopiert={kopiert()}
            onKopieren={() =>
              void navigator.clipboard.writeText(auftrag()).then(() => setKopiert(true))
            }
          />
        </Schritt>
        <Schritt nummer={3}>{m.erstellen_schritt_3()}</Schritt>
        <Schritt nummer={4}>{m.erstellen_schritt_4()}</Schritt>
      </ol>
    </Dialog>
  );
};

const Schritt = (props: { nummer: number; children: JSX.Element }) => (
  <li class="flex gap-3">
    <span
      aria-hidden="true"
      class="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent font-semibold text-meta tabular-nums"
    >
      {props.nummer}
    </span>
    <div class="flex min-w-0 flex-1 flex-col items-start gap-3 pt-0.5">{props.children}</div>
  </li>
);
