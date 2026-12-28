import type { Nav } from "@speicherstadt/docs";

/** Das Menü: Datei ohne .md und ihr Name, zugleich Titel einer Seite ohne eigenes `title:`. Neue Seiten hier ergänzen. */
export const nav: Nav = [
  ["index", "Abgeholt"],
  ["ueberblick", "Documentation"],
  ["ki-assistenten", "AI assistants"],
  ["faq", "FAQ"],
  {
    label: "Set up",
    items: [
      ["schnellstart", "Quick start"],
      ["daten-und-sicherheit", "Data and security"],
      ["sicherung", "Backup and moving"],
    ],
  },
  {
    label: "Fetch invoices",
    items: [
      ["anmelden", "Signing in"],
      ["microsoft-postfach", "Microsoft mailbox"],
      ["zugangsdaten-quellen", "Credential sources"],
      ["rezepte", "Recipes"],
    ],
  },
  {
    label: "Pass them on",
    items: [
      ["weitergabe", "Forwarding"],
      ["ziele-einrichten", "Destinations"],
      ["per-e-mail", "By e-mail"],
    ],
  },
  {
    label: "Development",
    items: [
      ["rezepte-entwickeln", "Developing recipes"],
      ["vorlagen-schreiben", "Destination templates"],
      ["api", "REST API"],
      ["mitwirken", "Contributing"],
    ],
  },
];
