/** Hell, dunkel oder wie das System; je Browser gemerkt (Bequemlichkeit, kein geteilter Zustand), wie in Soll */
import { createSignal } from "solid-js";

export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

/** Auch index.html liest ihn, damit die Seite nicht erst hell aufblitzt */
const STORAGE_KEY = "abgeholt-theme";
/** Bis 0.2.5 hieß der Schlüssel deutsch, mit den Werten „hell“ und „dunkel“ */
const LEGACY_KEY = "abgeholt-thema";
const LEGACY_THEMES: Record<string, Theme> = { hell: "light", dunkel: "dark" };

export type ThemeStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Übernimmt ein Thema unter dem alten Schlüssel einmal in den neuen */
const moveLegacyTheme = (store: ThemeStorage) => {
  const legacy = store.getItem(LEGACY_KEY);
  if (legacy === null) return;
  const theme = LEGACY_THEMES[legacy];
  if (theme && store.getItem(STORAGE_KEY) === null) store.setItem(STORAGE_KEY, theme);
  store.removeItem(LEGACY_KEY);
};

const storage = (): ThemeStorage | undefined => {
  try {
    return localStorage;
  } catch {
    return undefined;
  }
};

/** Das gespeicherte Thema, sonst „system“ (auch wenn der Speicher gesperrt ist) */
export const readTheme = (store: ThemeStorage | undefined): Theme => {
  try {
    if (store) moveLegacyTheme(store);
    const value = store?.getItem(STORAGE_KEY);
    return THEMES.find((t) => t === value) ?? "system";
  } catch {
    return "system";
  }
};

/** Setzt data-theme an <html>, das styles.css liest; „system“ entfernt es */
export const applyTheme = (root: HTMLElement, theme: Theme) => {
  if (theme === "system") delete root.dataset.theme;
  else root.dataset.theme = theme;
};

const [theme, setTheme] = createSignal(readTheme(storage()));

export { theme };

export const chooseTheme = (next: Theme) => {
  setTheme(next);
  try {
    storage()?.setItem(STORAGE_KEY, next);
  } catch {
    // Private Fenster lehnen Speicher ab; das Thema gilt dann bis zum Neuladen
  }
  applyTheme(document.documentElement, next);
};
