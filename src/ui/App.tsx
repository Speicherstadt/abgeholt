import { For } from "solid-js";
import { Tabs } from "./components/tabs.tsx";
import { Einstellungen } from "./pages/Einstellungen.tsx";
import { Konten } from "./pages/Konten.tsx";
import { Rechnungen } from "./pages/Rechnungen.tsx";
import { Rezepte } from "./pages/Rezepte.tsx";
import { Weitergabe } from "./pages/Weitergabe.tsx";
import { m } from "./paraglide/messages.js";
import { getLocale, type Locale, locales, setLocale } from "./paraglide/runtime.js";

const tabs = [
  { id: "konten", label: m.tab_konten(), inhalt: () => <Konten /> },
  { id: "rechnungen", label: m.tab_rechnungen(), inhalt: () => <Rechnungen /> },
  { id: "weitergabe", label: m.tab_weitergabe(), inhalt: () => <Weitergabe /> },
  { id: "rezepte", label: m.tab_rezepte(), inhalt: () => <Rezepte /> },
  { id: "einstellungen", label: m.tab_einstellungen(), inhalt: () => <Einstellungen /> },
];

/** Name jeder Sprache in ihr selbst, damit man sie auch in der fremden Oberfläche findet */
const sprachNamen: Record<Locale, string> = { de: "Deutsch", en: "English" };

const start = () => {
  const hash = location.hash.slice(1);
  return tabs.some((t) => t.id === hash) ? hash : "konten";
};

export const App = () => (
  <main class="mx-auto flex max-w-6xl flex-col gap-4 p-4 md:p-6">
    <header class="flex flex-wrap items-baseline gap-3">
      {/* i18n-ignore: Produktname */}
      <h1 class="font-semibold text-[18px]">Abgeholt</h1>
      <p class="text-muted-foreground">{m.app_untertitel()}</p>
      <select
        aria-label={m.sprache_label()}
        class="ms-auto h-8 rounded-md border border-control-border bg-background px-2 text-[13px]"
        value={getLocale()}
        // setLocale lädt die Seite neu; alle Texte kommen dann in der neuen Sprache
        onChange={(event) => setLocale(event.currentTarget.value as Locale)}
      >
        <For each={locales}>
          {(locale) => (
            <option value={locale} lang={locale} selected={locale === getLocale()}>
              {sprachNamen[locale]}
            </option>
          )}
        </For>
      </select>
    </header>
    <Tabs
      label={m.tabs_label()}
      tabs={tabs}
      start={start()}
      onWechsel={(id) => history.replaceState(null, "", `#${id}`)}
    />
  </main>
);
