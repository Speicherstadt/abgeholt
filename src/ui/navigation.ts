/**
 * Die Bereiche der App und welcher gerade offen ist. Der Bereich steht im Anker der Adresse (`#rechnungen`), damit
 * Zurück, Lesezeichen und Neuladen funktionieren; ein fremder Anker lässt den Bereich, wie er ist.
 */
import { BookOpen, KeyRound, Receipt, Send, Settings } from "lucide";
import { createSignal } from "solid-js";
import type { IconNode } from "./components/icon.tsx";
import { m } from "./paraglide/messages.js";

export const bereiche = [
  { id: "konten", name: m.tab_konten, icon: KeyRound },
  { id: "rechnungen", name: m.tab_rechnungen, icon: Receipt },
  { id: "weitergabe", name: m.tab_weitergabe, icon: Send },
  { id: "rezepte", name: m.tab_rezepte, icon: BookOpen },
  { id: "einstellungen", name: m.tab_einstellungen, icon: Settings },
] as const satisfies readonly { id: string; name: () => string; icon: IconNode }[];

export type BereichId = (typeof bereiche)[number]["id"];

const ausAnker = (): BereichId | null => {
  const hash = location.hash.slice(1);
  return bereiche.find((b) => b.id === hash)?.id ?? null;
};

const [bereich, setBereich] = createSignal<BereichId>(ausAnker() ?? "konten");

export { bereich };

addEventListener("hashchange", () => {
  const neu = ausAnker();
  if (neu) setBereich(neu);
});

/** Zu einem Bereich wechseln, auch aus einer Seite heraus („Zu den Konten“) */
export const geheZu = (id: BereichId) => {
  location.hash = id;
};

/** Aus dem Katalog: Konto für ein Rezept anlegen; die Seite Konten öffnet das Formular damit */
const [kontoFuer, setKontoFuer] = createSignal<string | null>(null);

export const kontoAnlegenFuer = (recipeId: string) => {
  setKontoFuer(recipeId);
  geheZu("konten");
};

/** Das vorgemerkte Rezept, einmal: danach ist es vergessen */
export const vorgemerktesRezept = () => {
  const id = kontoFuer();
  setKontoFuer(null);
  return id;
};
