import { Tabs } from "./components/tabs.tsx";
import { Konten } from "./pages/Konten.tsx";
import { Rechnungen } from "./pages/Rechnungen.tsx";
import { Rezepte } from "./pages/Rezepte.tsx";
import { Weitergabe } from "./pages/Weitergabe.tsx";

const tabs = [
  { id: "konten", label: "Konten", inhalt: () => <Konten /> },
  { id: "rechnungen", label: "Rechnungen", inhalt: () => <Rechnungen /> },
  { id: "weitergabe", label: "Weitergabe", inhalt: () => <Weitergabe /> },
  { id: "rezepte", label: "Rezepte", inhalt: () => <Rezepte /> },
] as const;

const start = () => {
  const hash = location.hash.slice(1);
  return tabs.some((t) => t.id === hash) ? hash : "konten";
};

export const App = () => (
  <main class="mx-auto flex max-w-6xl flex-col gap-4 p-4 md:p-6">
    <header class="flex items-baseline gap-3">
      <h1 class="font-semibold text-[18px]">Abgeholt</h1>
      <p class="text-muted-foreground">Rechnungen aus Online-Portalen</p>
    </header>
    <Tabs
      label="Bereiche"
      tabs={tabs}
      start={start()}
      onWechsel={(id) => history.replaceState(null, "", `#${id}`)}
    />
  </main>
);
