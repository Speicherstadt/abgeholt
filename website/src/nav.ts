import type { Nav } from "@speicherstadt/docs";

/** Das Menü: Datei ohne .md und ihr Name, zugleich Titel einer Seite ohne eigenes `title:`. Neue Seiten hier ergänzen. */
export const nav: Nav = [
  ["index", "Abgeholt"],
  ["schnellstart", "Quick start"],
  ["anmelden", "Signing in"],
  ["zugangsdaten-quellen", "Credential sources"],
  ["rezepte", "Recipes"],
  ["weitergabe", "Forwarding"],
  ["sicherung", "Backup and moving"],
  ["rezepte-entwickeln", "Developing recipes"],
  ["api", "REST API"],
  ["ki-assistenten", "AI assistants"],
  ["faq", "FAQ"],
  {
    label: "Development",
    items: [
      ["mitwirken", "Contributing"],
      ["plan", "Plan"],
    ],
  },
];
