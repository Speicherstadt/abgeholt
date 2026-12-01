/** Hell, dunkel oder System als drei Knöpfe, wie in Soll; in der Seitenleiste und unter Einstellungen */
import { Monitor, Moon, Sun } from "lucide";
import { For } from "solid-js";
import { cn } from "./components/cn.ts";
import { Icon } from "./components/icon.tsx";
import { m } from "./paraglide/messages.js";
import { THEMEN, type Thema, thema, waehleThema } from "./thema.ts";

const NAMEN: Record<Thema, () => string> = {
  system: m.thema_system,
  hell: m.thema_hell,
  dunkel: m.thema_dunkel,
};
const ICONS = { system: Monitor, hell: Sun, dunkel: Moon } as const;

export const Themawahl = (props: { class?: string }) => (
  <fieldset
    aria-label={m.thema_label()}
    class={cn(
      "grid grid-cols-3 gap-0.5 rounded-md border border-border bg-background p-0.5",
      props.class,
    )}
  >
    <For each={THEMEN}>
      {(wert) => (
        <button
          type="button"
          aria-pressed={thema() === wert ? "true" : "false"}
          aria-label={NAMEN[wert]()}
          title={NAMEN[wert]()}
          class={cn(
            "flex h-7 items-center justify-center rounded-sm transition-colors focus-visible:outline-2 focus-visible:outline-foreground max-md:h-10",
            thema() === wert
              ? "bg-accent text-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
          onClick={() => waehleThema(wert)}
        >
          <Icon icon={ICONS[wert]} size={15} />
        </button>
      )}
    </For>
  </fieldset>
);
