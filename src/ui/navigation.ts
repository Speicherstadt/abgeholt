/**
 * Die Bereiche der App und welcher gerade offen ist. Der Bereich steht im Anker der Adresse (`#invoices`), damit
 * Zurück, Lesezeichen und Neuladen funktionieren; ein fremder Anker lässt den Bereich, wie er ist. Nach einem / folgt
 * ein Teil des Bereichs, etwa der Tab der Einstellungen (`#settings/ai`).
 */
import { BookOpen, KeyRound, Receipt, Send, Settings } from "lucide";
import { createSignal } from "solid-js";
import type { IconNode } from "./components/icon.tsx";
import { m } from "./paraglide/messages.js";

export const sections = [
  { id: "accounts", name: m.tab_accounts, icon: KeyRound },
  { id: "invoices", name: m.tab_invoices, icon: Receipt },
  { id: "forwarding", name: m.tab_forwarding, icon: Send },
  { id: "recipes", name: m.tab_recipes, icon: BookOpen },
  { id: "settings", name: m.tab_settings, icon: Settings },
] as const satisfies readonly { id: string; name: () => string; icon: IconNode }[];

export type SectionId = (typeof sections)[number]["id"];

const fromHash = (): { id: SectionId; part: string | null } | null => {
  const [hash = "", part] = location.hash.slice(1).split("/");
  const id = sections.find((b) => b.id === hash)?.id;
  return id ? { id, part: part || null } : null;
};

const start = fromHash();
const [section, setSection] = createSignal<SectionId>(start?.id ?? "accounts");
const [part, setPart] = createSignal<string | null>(start?.part ?? null);

/** Der Teil des Bereichs aus dem Anker (`#settings/ai` → „ai“), sonst null */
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
  goTo("accounts");
};

/** Das vorgemerkte Rezept, einmal: danach ist es vergessen */
export const takePendingRecipe = () => {
  const id = pendingRecipe();
  setPendingRecipe(null);
  return id;
};
