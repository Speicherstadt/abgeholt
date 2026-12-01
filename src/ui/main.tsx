import { render } from "@solidjs/web";
import "./components/styles.css";
import { App } from "./App.tsx";
import { demoStarten } from "./api.ts";
import { getLocale } from "./paraglide/runtime.js";

// Sprache für Screenreader und Silbentrennung
document.documentElement.lang = getLocale();

// Die Demo auf speicherstadt.org/abgeholt/demo/ hat keinen Server: Die Antworten kommen aus dem Browser. Im
// normalen Build fällt der Zweig samt Modul weg.
if (import.meta.env.VITE_DEMO === "1") demoStarten(await import("./demo/api.ts"));

render(() => <App />, document.getElementById("app")!);
