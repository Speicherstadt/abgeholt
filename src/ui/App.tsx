/**
 * Die Hülle der App wie in den anderen Speicherstadt-Apps: ab md eine Seitenleiste mit den Bereichen, darunter eine
 * Leiste am unteren Rand (Ziele mindestens 44 px). Ein Punkt am Bereich zeigt, wo etwas auf dich wartet.
 */
import { PackageCheck } from "lucide";
import { createEffect, For, Match, onSettled, Show, Switch } from "solid-js";
import { istDemo } from "./api.ts";
import { Icon, type IconNode } from "./components/icon.tsx";
import { Themawahl } from "./darstellung.tsx";
import { type BereichId, bereich, bereiche, geheZu } from "./navigation.ts";
import { Einstellungen } from "./pages/Einstellungen.tsx";
import { Konten } from "./pages/Konten.tsx";
import { Rechnungen } from "./pages/Rechnungen.tsx";
import { Rezepte } from "./pages/Rezepte.tsx";
import { Weitergabe } from "./pages/Weitergabe.tsx";
import { m } from "./paraglide/messages.js";
import { Sprachwahl } from "./sprache.tsx";
import { ueberblick, ueberblickBeobachten } from "./ueberblick.ts";

// i18n-ignore: Produktname
const produkt = "Abgeholt";

/** Braucht der Bereich Aufmerksamkeit? */
const achtung = (id: BereichId) =>
  (id === "konten" && ueberblick().accountsNeedingAttention > 0) ||
  (id === "weitergabe" && ueberblick().failedDeliveries > 0);

const Punkt = (props: { id: BereichId; class?: string }) => (
  <Show when={achtung(props.id)}>
    <span
      class={`size-2 shrink-0 rounded-full bg-warning ${props.class ?? ""}`}
      aria-hidden="true"
    />
    <span class="sr-only">{m.nav_achtung()}</span>
  </Show>
);

const Marke = () => (
  <span class="flex items-center gap-2.5">
    <span
      aria-hidden="true"
      class="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground"
    >
      <Icon icon={PackageCheck} size={18} />
    </span>
    <span class="flex min-w-0 flex-col leading-tight">
      <span class="font-semibold text-titel" translate="no">
        {produkt}
      </span>
      <span class="text-meta text-muted-foreground">{m.app_untertitel()}</span>
    </span>
  </span>
);

const Eintrag = (props: { id: BereichId; name: string; icon: IconNode }) => (
  <button
    type="button"
    onClick={() => geheZu(props.id)}
    aria-current={bereich() === props.id ? "page" : undefined}
    class="flex min-h-9 items-center text-start gap-2.5 rounded-sm px-2.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-foreground aria-[current=page]:bg-accent aria-[current=page]:text-foreground"
  >
    <Icon icon={props.icon} />
    <span class="flex-1">{props.name}</span>
    <Punkt id={props.id} />
  </button>
);

const Seitenleiste = () => (
  <nav
    aria-label={m.nav_bereiche()}
    class="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-1 border-e border-border bg-muted px-3 py-5 md:flex"
  >
    <div class="px-2 pb-5">
      <Marke />
    </div>
    <For each={bereiche.filter((b) => b.id !== "einstellungen")}>
      {(b) => <Eintrag id={b.id} name={b.name()} icon={b.icon} />}
    </For>
    <div class="mt-auto flex flex-col gap-3 border-t border-border pt-3">
      <Eintrag id="einstellungen" name={m.tab_einstellungen()} icon={bereiche[4].icon} />
      <Themawahl />
      <Sprachwahl />
      <p class="px-1 text-mini text-muted-foreground tabular-nums" translate="no">
        {produkt} {__APP_VERSION__}
      </p>
    </div>
  </nav>
);

const TabLeiste = () => (
  <nav
    aria-label={m.nav_bereiche()}
    class="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
  >
    <For each={bereiche}>
      {(b) => (
        <button
          type="button"
          onClick={() => geheZu(b.id)}
          aria-current={bereich() === b.id ? "page" : undefined}
          class="flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 px-0.5 text-mini text-muted-foreground aria-[current=page]:text-foreground"
        >
          <span class="relative">
            <Icon icon={b.icon} size={22} />
            <Punkt id={b.id} class="absolute -end-1 -top-0.5 ring-2 ring-background" />
          </span>
          <span class="max-w-full truncate">{b.name()}</span>
        </button>
      )}
    </For>
  </nav>
);

export const App = () => {
  onSettled(ueberblickBeobachten);
  createEffect(
    () => bereiche.find((b) => b.id === bereich())?.name(),
    (name) => {
      document.title = `${name} · ${produkt}`;
    },
  );
  let inhalt: HTMLElement | undefined;
  return (
    <div class="flex min-h-dvh">
      <button
        type="button"
        class="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:start-3 focus:top-3"
        // Kein Link: der Anker der Adresse gehört der Navigation; der Sprung setzt nur den Fokus
        onClick={() => inhalt?.focus()}
      >
        {m.zum_inhalt()}
      </button>
      <Seitenleiste />
      <div class="flex min-w-0 flex-1 flex-col">
        <Show when={istDemo()}>
          <p class="border-b border-border bg-warning-surface px-4 py-2 text-center text-foreground md:px-8">
            {m.demo_hinweis()}
          </p>
        </Show>
        <header class="flex h-14 shrink-0 items-center border-b border-border px-4 md:hidden">
          <Marke />
        </header>
        <main
          id="inhalt"
          tabindex={-1}
          ref={(el) => {
            inhalt = el;
          }}
          class="mx-auto flex w-full min-w-0 max-w-6xl flex-1 flex-col gap-6 px-4 pt-6 pb-24 outline-none md:px-8 md:pt-8 md:pb-10"
        >
          <Switch>
            <Match when={bereich() === "konten"}>
              <Konten />
            </Match>
            <Match when={bereich() === "rechnungen"}>
              <Rechnungen />
            </Match>
            <Match when={bereich() === "weitergabe"}>
              <Weitergabe />
            </Match>
            <Match when={bereich() === "rezepte"}>
              <Rezepte />
            </Match>
            <Match when={bereich() === "einstellungen"}>
              <Einstellungen />
            </Match>
          </Switch>
        </main>
      </div>
      <TabLeiste />
    </div>
  );
};
