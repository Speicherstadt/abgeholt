import { For } from "solid-js";
import { cn } from "./components/cn.ts";
import { m } from "./paraglide/messages.js";
import { getLocale, type Locale, locales, setLocale } from "./paraglide/runtime.js";

/** Name jeder Sprache in ihr selbst, damit man sie auch in der fremden Oberfläche findet */
const LANGUAGE_NAMES: Record<Locale, string> = { de: "Deutsch", en: "English" };

/** Auswahl der Sprache; setLocale lädt die Seite neu, alle Texte kommen dann in der neuen Sprache */
export const LanguagePicker = (props: { class?: string }) => (
  <select
    aria-label={m.language_label()}
    class={cn(
      "h-9 w-full min-w-0 rounded-md border border-control-border bg-background px-3 max-md:h-11",
      props.class,
    )}
    onChange={(event) => setLocale(event.currentTarget.value as Locale)}
  >
    <For each={locales}>
      {(locale) => (
        <option value={locale} lang={locale} translate="no" selected={locale === getLocale()}>
          {LANGUAGE_NAMES[locale]}
        </option>
      )}
    </For>
  </select>
);
