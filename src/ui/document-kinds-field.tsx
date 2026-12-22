/** Häkchengruppe der Dokumentenarten in den Dialogen der Ziele. */
import { createMemo, For } from "solid-js";
import { api } from "./api.ts";
import { documentKindOptions } from "./document-kinds.ts";
import { LoadingArea } from "./pages/Shared.tsx";
import { m } from "./paraglide/messages.js";

/** Standard für neue Ziele und Vorlagen: nur Rechnungen */
export const DEFAULT_TARGET_KINDS = ["invoice"];

export const DocumentKindsField = (props: {
  selected: string[];
  onChange: (next: string[]) => void;
}) => {
  const recipes = createMemo(() => api.recipes().then((r) => r.data));
  const options = () => documentKindOptions(recipes(), props.selected);
  const toggle = (id: string, checked: boolean) => {
    props.onChange(
      checked
        ? [...new Set([...props.selected, id])]
        : props.selected.filter((kind) => kind !== id),
    );
  };
  return (
    <fieldset class="flex flex-col gap-1">
      <legend class="mb-1 font-medium">{m.target_kinds_field()}</legend>
      <LoadingArea repeat>
        <div class="flex flex-col overflow-hidden rounded-lg border border-border">
          <For each={options()}>
            {(option) => (
              <label class="flex min-h-9 items-center gap-2 border-b border-border px-3 last:border-b-0 max-md:min-h-11">
                <input
                  type="checkbox"
                  value={option.id}
                  class="size-4 accent-primary max-md:size-5"
                  checked={props.selected.includes(option.id)}
                  onChange={(event) => toggle(option.id, event.currentTarget.checked)}
                />
                {option.label}
              </label>
            )}
          </For>
        </div>
        <p class="text-meta text-muted-foreground">{m.target_kinds_field_hint()}</p>
      </LoadingArea>
    </fieldset>
  );
};
