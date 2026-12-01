import { Globe, Plug } from "lucide";
import { createMemo, For, Loading, Show } from "solid-js";
import { api } from "../api.ts";
import { Badge } from "../components/badge.tsx";
import { Icon } from "../components/icon.tsx";
import { m } from "../paraglide/messages.js";
import { Markdown } from "./Markdown.tsx";
import { Fehler, Kopf, Laedt, Leer } from "./Teile.tsx";

export const Rezepte = () => {
  const recipes = createMemo(() => api.recipes());
  return (
    <>
      <Kopf titel={m.rezepte_titel()} beschreibung={m.rezepte_intro()} />
      <Loading fallback={<Laedt />}>
        <For each={recipes().errors}>
          {(e) => <Fehler text={m.rezept_nicht_geladen({ id: e.id, meldung: e.message })} />}
        </For>
        <Show when={recipes().data.length > 0} fallback={<Leer>{m.rezepte_leer()}</Leer>}>
          <ul class="grid gap-4 md:grid-cols-2">
            <For each={recipes().data}>
              {(recipe) => (
                <li class="flex flex-col gap-3 rounded-lg border border-border p-5">
                  <div class="flex items-start gap-3">
                    <span
                      aria-hidden="true"
                      class="flex size-9 shrink-0 items-center justify-center rounded-md bg-accent text-muted-foreground"
                    >
                      <Icon icon={recipe.kind === "api" ? Plug : Globe} />
                    </span>
                    <div class="flex min-w-0 flex-1 flex-col">
                      <span class="flex flex-wrap items-center gap-2">
                        <span class="font-semibold text-titel">{recipe.name}</span>
                        <Badge>{recipe.kind === "api" ? m.art_api() : m.art_browser()}</Badge>
                      </span>
                      <span class="font-mono text-meta text-muted-foreground" translate="no">
                        {recipe.id} · v{recipe.version}
                      </span>
                    </div>
                  </div>
                  <Show when={recipe.readme}>
                    {(readme) => <Markdown text={readme()} class="text-muted-foreground" />}
                  </Show>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </Loading>
    </>
  );
};
