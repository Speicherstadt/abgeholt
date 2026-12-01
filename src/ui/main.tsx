import { render } from "@solidjs/web";
import "./components/styles.css";
import { App } from "./App.tsx";
import { getLocale } from "./paraglide/runtime.js";

// Sprache für Screenreader und Silbentrennung
document.documentElement.lang = getLocale();

render(() => <App />, document.getElementById("app")!);
