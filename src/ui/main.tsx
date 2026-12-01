import { render } from "@solidjs/web";
import "./components/styles.css";
import { App } from "./App.tsx";
import { demoStarten } from "./api.ts";
import { getLocale } from "./paraglide/runtime.js";
import { liesThema, wendeThemaAn } from "./thema.ts";

// Sprache für Screenreader und Silbentrennung
document.documentElement.lang = getLocale();
// Hell oder dunkel wie gespeichert (index.html setzt es schon vor dem ersten Bild)
try {
  wendeThemaAn(document.documentElement, liesThema(localStorage));
} catch {
  // Speicher gesperrt: wie das System
}

// Die Demo auf speicherstadt.org/abgeholt/demo/ hat keinen Server: Die Antworten kommen aus dem Browser. Im
// normalen Build fällt der Zweig samt Modul weg.
if (import.meta.env.VITE_DEMO === "1") demoStarten(await import("./demo/api.ts"));

render(() => <App />, document.getElementById("app")!);
