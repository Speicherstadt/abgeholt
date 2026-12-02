/**
 * Die Bereiche der App und welcher gerade offen ist. Der Bereich steht im Anker der Adresse (`#rechnungen`), damit
 * Zurück, Lesezeichen und Neuladen funktionieren; ein fremder Anker lässt den Bereich, wie er ist. Nach einem / folgt
 * ein Teil des Bereichs, etwa der Tab der Einstellungen (`#einstellungen/ki`).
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

const ausAnker = (): { id: BereichId; teil: string | null } | null => {
  const [hash = "", teil] = location.hash.slice(1).split("/");
  const id = bereiche.find((b) => b.id === hash)?.id;
  return id ? { id, teil: teil || null } : null;
};

const start = ausAnker();
const [bereich, setBereich] = createSignal<BereichId>(start?.id ?? "konten");
const [teil, setTeil] = createSignal<string | null>(start?.teil ?? null);

/** Der Teil des Bereichs aus dem Anker (`#einstellungen/ki` → „ki“), sonst null */
export { bereich, teil };

addEventListener("hashchange", () => {
  const neu = ausAnker();
  if (!neu) return;
  setBereich(neu.id);
  setTeil(neu.teil);
});

/** Zu einem Bereich wechseln, auch aus einer Seite heraus („Zu den Konten“), wahlweise zu einem Teil davon */
export const geheZu = (id: BereichId, zuTeil?: string) => {
  location.hash = zuTeil ? `${id}/${zuTeil}` : id;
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
