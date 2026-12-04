/**
 * Die Bereiche der App und welcher gerade offen ist. Der Bereich steht im Anker der Adresse (`#rechnungen`), damit
 * Zurück, Lesezeichen und Neuladen funktionieren; ein fremder Anker lässt den Bereich, wie er ist. Nach einem / folgt
 * ein Teil des Bereichs, etwa der Tab der Einstellungen (`#einstellungen/ki`).
 */
import { BookOpen, KeyRound, Receipt, Send, Settings } from "lucide";
import { createSignal } from "solid-js";
import type { IconNode } from "./components/icon.tsx";
import { m } from "./paraglide/messages.js";

export const sections = [
  { id: "konten", name: m.tab_konten, icon: KeyRound },
  { id: "rechnungen", name: m.tab_rechnungen, icon: Receipt },
  { id: "weitergabe", name: m.tab_weitergabe, icon: Send },
  { id: "rezepte", name: m.tab_rezepte, icon: BookOpen },
  { id: "einstellungen", name: m.tab_einstellungen, icon: Settings },
] as const satisfies readonly { id: string; name: () => string; icon: IconNode }[];

export type SectionId = (typeof sections)[number]["id"];

const fromHash = (): { id: SectionId; part: string | null } | null => {
  const [hash = "", part] = location.hash.slice(1).split("/");
  const id = sections.find((b) => b.id === hash)?.id;
  return id ? { id, part: part || null } : null;
};

const start = fromHash();
const [section, setSection] = createSignal<SectionId>(start?.id ?? "konten");
const [part, setPart] = createSignal<string | null>(start?.part ?? null);

/** Der Teil des Bereichs aus dem Anker (`#einstellungen/ki` → „ki“), sonst null */
export { part, section };

addEventListener("hashchange", () => {
  const next = fromHash();
  if (!next) return;
  setSection(next.id);
  setPart(next.part);
});

/** Zu einem Bereich wechseln, auch aus einer Seite heraus („Zu den Konten“), wahlweise zu einem Teil davon */
export const goTo = (id: SectionId, toPart?: string) => {
  location.hash = toPart ? `${id}/${toPart}` : id;
};

/** Aus dem Katalog: Konto für ein Rezept anlegen; die Seite Konten öffnet das Formular damit */
const [pendingRecipe, setPendingRecipe] = createSignal<string | null>(null);

export const createAccountFor = (recipeId: string) => {
  setPendingRecipe(recipeId);
  goTo("konten");
};

/** Das vorgemerkte Rezept, einmal: danach ist es vergessen */
export const takePendingRecipe = () => {
  const id = pendingRecipe();
  setPendingRecipe(null);
  return id;
};
