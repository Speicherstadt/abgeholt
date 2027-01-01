import type { Nav } from "@speicherstadt/docs";

/** Das Menü: Datei ohne .md, englischer Name (zugleich Titel einer Seite ohne eigenes `title:`) und deutscher Name. Neue Seiten hier ergänzen. */
export const nav: Nav = [
  ["index", "Abgeholt", "Abgeholt"],
  ["ueberblick", "Documentation", "Dokumentation"],
  ["ki-assistenten", "AI assistants", "KI-Assistenten"],
  ["faq", "FAQ", "Häufige Fragen"],
  {
    label: ["Set up", "Einrichten"],
    items: [
      ["schnellstart", "Quick start", "Schnellstart"],
      ["daten-und-sicherheit", "Data and security", "Daten und Sicherheit"],
      ["sicherung", "Backup and moving", "Sicherung und Umzug"],
    ],
  },
  {
    label: ["Fetch invoices", "Rechnungen abrufen"],
    items: [
      ["anmelden", "Signing in", "Anmelden"],
      ["microsoft-postfach", "Microsoft mailbox", "Microsoft-Postfach"],
      ["zugangsdaten-quellen", "Credential sources", "Zugangsdaten-Quellen"],
      ["rezepte", "Recipes", "Rezepte"],
    ],
  },
  {
    label: ["Pass them on", "Weitergeben"],
    items: [
      ["weitergabe", "Forwarding", "Weitergabe"],
      ["ziele-einrichten", "Destinations", "Ziele"],
      ["per-e-mail", "By e-mail", "Per E-Mail"],
    ],
  },
  {
    label: ["Development", "Entwicklung"],
    items: [
      ["rezepte-entwickeln", "Developing recipes", "Rezepte entwickeln"],
      ["vorlagen-schreiben", "Destination templates", "Ziel-Vorlagen"],
      ["api", "REST API", "REST-API"],
      ["mitwirken", "Contributing", "Mitwirken"],
    ],
  },
];
