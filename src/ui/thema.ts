/** Hell, dunkel oder wie das System; je Browser gemerkt (Bequemlichkeit, kein geteilter Zustand), wie in Soll */
import { createSignal } from "solid-js";

export const THEMEN = ["system", "hell", "dunkel"] as const;
export type Thema = (typeof THEMEN)[number];

/** Auch index.html liest ihn, damit die Seite nicht erst hell aufblitzt */
const SCHLUESSEL = "abgeholt-thema";

export type Ablage = Pick<Storage, "getItem" | "setItem">;

const ablage = (): Ablage | undefined => {
  try {
    return localStorage;
  } catch {
    return undefined;
  }
};

/** Das gespeicherte Thema, sonst „system“ (auch wenn der Speicher gesperrt ist) */
export const liesThema = (speicher: Ablage | undefined): Thema => {
  try {
    const wert = speicher?.getItem(SCHLUESSEL);
    return THEMEN.find((t) => t === wert) ?? "system";
  } catch {
    return "system";
  }
};

/** Setzt data-theme an <html>, das styles.css liest; „system“ entfernt es */
export const wendeThemaAn = (root: HTMLElement, thema: Thema) => {
  if (thema === "system") delete root.dataset.theme;
  else root.dataset.theme = thema === "dunkel" ? "dark" : "light";
};

const [thema, setThema] = createSignal(liesThema(ablage()));

export { thema };

export const waehleThema = (neu: Thema) => {
  setThema(neu);
  try {
    ablage()?.setItem(SCHLUESSEL, neu);
  } catch {
    // Private Fenster lehnen Speicher ab; das Thema gilt dann bis zum Neuladen
  }
  wendeThemaAn(document.documentElement, neu);
};
