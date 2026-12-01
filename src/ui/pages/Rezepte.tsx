import { createMemo, For, Loading, Show } from "solid-js";
import { api } from "../api.ts";
import { Badge } from "../components/badge.tsx";
import { Abschnitt, Leer } from "./Teile.tsx";

export const Rezepte = () => {
  const recipes = createMemo(() => api.recipes());
  return (
    <Abschnitt titel="Rezepte">
      <p class="text-muted-foreground">
        Ein Ordner pro Portal unter <code>recipes/</code>. Neue Rezepte und Reparaturen schreibt ein
        Agent mit dem Skill <code>recipe-author</code>.
      </p>
      <Loading fallback={<p class="text-muted-foreground">Lädt …</p>}>
        <For each={recipes().errors}>
          {(e) => (
            <p role="alert" class="rounded-md border border-danger px-3 py-2 text-danger">
              Rezept {e.id} nicht geladen: {e.message}
            </p>
          )}
        </For>
        <Show when={recipes().data.length > 0} fallback={<Leer>Noch keine Rezepte.</Leer>}>
          <ul class="grid gap-3 md:grid-cols-2">
            <For each={recipes().data}>
              {(recipe) => (
                <li class="flex flex-col gap-2 rounded-lg border border-border p-4">
                  <div class="flex items-center gap-2">
                    <span class="font-medium">{recipe.name}</span>
                    <Badge>{recipe.kind === "api" ? "API" : "Browser"}</Badge>
                    <span class="text-muted-foreground">
                      {recipe.id} {recipe.version}
                    </span>
                  </div>
                  <Show when={recipe.readme}>
                    {(readme) => (
                      <pre class="whitespace-pre-wrap font-sans text-muted-foreground">
                        {readme()}
                      </pre>
                    )}
                  </Show>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </Loading>
    </Abschnitt>
  );
};
