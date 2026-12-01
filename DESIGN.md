# Design

Wie Abgeholt aussieht und sich bedient, für Menschen und Agenten. Grundlage sind die Komponenten und Farben von
Soll (die von Kennwort stammen): ruhig, kompakt, Zinc-Grautöne, Geist. Abgeholt ist ein Arbeitswerkzeug
(Betriebsmodus **Operate**): Präzision, Überblick und Ruhe zählen mehr als Dekoration. Bei Widerspruch gilt diese
Datei. Eine neue Regel kommt im selben Pull Request hierher wie die Änderung, die sie braucht.

## Grundsätze

- **Stand auf einen Blick**: Je Konto steht in einer Zeile, ob es angemeldet ist, wann zuletzt abgerufen wurde und
  mit welchem Ergebnis. Was Handeln braucht („Anmeldung nötig“, „wartet auf dich“, gescheiterte Zustellung), fällt
  auf; alles andere ist ruhig.
- **Fehler mit Ort**: Ein Fehler nennt den Schritt des Rezepts und die Meldung des Portals („Schritt ‚Bestellungen
  lesen‘: …“), nie nur „fehlgeschlagen“. Der nächste Schritt (Anmelden, Erneut senden) steht daneben.
- **Vertrauen bei Zugängen**: Gespeicherte Geheimnisse erscheinen nie, nur „Gespeichert“; was Abgeholt mit
  Passwort, Postfach und Sitzung tut, steht in einem Satz am Feld.
- **Ruhig und dicht**: viel Information auf wenig Platz; keine Verläufe, keine Schatten außer bei schwebenden
  Elementen (Dialoge).
- **Eine Hauptaktion je Ansicht**, dunkel gefüllt (`primary`); alles andere umrandet (`outline`) oder schlicht
  (`ghost`). Aktionen in Tabellenzeilen sind nie `primary`.
- **Nichts springt**: Die Seite behält ihre Breite, wenn die Scrollleiste erscheint (`scrollbar-gutter: stable`);
  Laden ersetzt keinen Inhalt, der schon da ist, und Knöpfe ändern beim Klick nicht ihre Größe.

## Farben

Tailwind 4 mit Zinc als Grundpalette; alle Werte als CSS-Variablen in `src/ui/components/styles.css`, hell und
dunkel, dem System folgend.

| Token | Hell | Dunkel | Wofür |
| --- | --- | --- | --- |
| `--background` | `#ffffff` | `#09090b` | Fläche |
| `--muted` | `#fafafa` | `#18181b` | Leiste der Reiter, ruhige Flächen |
| `--accent` | `#f4f4f5` | `#27272a` | gewählte Zeile, Hover |
| `--border` | `#e4e4e7` | `#27272a` | Linien, Rahmen von Karten und Tabellen |
| `--control-border` | `#878790` | `#71717a` | Rahmen interaktiver Felder und Outline-Knöpfe (mindestens 3:1) |
| `--foreground` | `#09090b` | `#fafafa` | Text |
| `--muted-foreground` | `#71717a` | `#a1a1aa` | Nebentext (mindestens 4,5:1) |
| `--primary` | `#18181b` | `#fafafa` | Hauptknopf |
| `--primary-foreground` | `#fafafa` | `#18181b` | Text auf `--primary` |
| `--success` | `#15803d` | `#4ade80` | Abruf erfolgreich, zugestellt |
| `--warning` | `#b45309` | `#fbbf24` | läuft, wartet, Anmeldung nötig |
| `--warning-surface` | `#fef3c7` | `#422006` | Fläche hinter Warnungen |
| `--danger` | `#b91c1c` | `#f87171` | fehlgeschlagen, gescheitert, Löschen |

Kein Rot/Grün als einziges Merkmal: dazu immer Text. Text auf `--warning-surface` steht in `--foreground` oder
`--warning`, nie in `--muted-foreground` (keine 4,5:1).

## Schrift und Maße

- **Geist** für Text, **Geist Mono** für Kennungen, URLs und Protokolle; selbst ausgeliefert. Ziffern in Tabellen
  gleich breit (`tabular-nums`), Beträge rechtsbündig.
- Größen: 12 px Nebentext, 13 px Text am Desktop, 15 px am Handy, 15 px Abschnittstitel, 18 px Name im Kopf.
- Abstände im 4-px-Raster (Tailwind-Stufen), keine freien Pixelwerte; Radien 6 px Knöpfe, 8 px Felder, 12 px Karten
  und Dialoge.
- Datum, Uhrzeit und Beträge über `datum`, `zeit` und `euro` (`src/ui/api.ts`), im Format der Sprache.
- Icons aus `lucide` über eine eigene `Icon`-Komponente (`lucide-solid` kennt nur Solid 1), 16 px am Desktop,
  20 px am Handy; Icon-Knöpfe immer mit `aria-label`.

## Aufbau

- **Kopf**: Name „Abgeholt“, Untertitel, rechts die Sprache. Darunter die Reiter Konten, Rechnungen, Weitergabe,
  Rezepte, Einstellungen; der gewählte steht im Anker der Adresse (`#rechnungen`).
- **Inhalt** höchstens 72 rem breit, mittig; je Abschnitt Titel links, Hauptaktion rechts, darunter ein Satz zur
  Einordnung, wo er nötig ist, dann Tabelle oder Formular.
- **Leer**: gestrichelter Kasten mit einem Satz, was hier erscheint und wie es dahin kommt.
- **Handy (unter `md`)**: Reiter umbrechen statt abschneiden; Tabellen scrollen waagerecht in ihrem Rahmen, die
  Seite nicht. Berührungsziele mindestens 44 px.

| Bereich | Inhalt |
| --- | --- |
| Konten | Tabelle: Name, Rezept, Anmeldung, letzter Abruf, Ergebnis, Aktionen (Abrufen, Anmelden, Protokoll, Bearbeiten); Hauptaktion „Konto anlegen“; Dialoge für Konto, Protokoll und Code |
| Rechnungen | Tabelle neueste zuerst: Datum, Rezept, Nummer, Titel, Betrag, Datei, Weitergabe; Klick zeigt darunter die Vorschau mit Herunterladen |
| Weitergabe | Ziele (Hauptaktion „Ziel anlegen“, daneben „Haben anbinden“), darunter die Zustellungen mit Stand und „Jetzt senden“ |
| Rezepte | Karten je Rezept mit Art (API, Browser), Version und Voraussetzungen; Ladefehler oben |
| Einstellungen | Postfach für Einmalcodes als Formular mit Anbieter-Vorlagen und „Verbindung testen“ |

## Komponenten

Eigene Komponenten in `src/ui/components/`, ohne Bibliothek, auf nativen Elementen (aus Soll):

| Komponente | Grundlage | Hinweise |
| --- | --- | --- |
| Button | `<button>` | Varianten `primary`, `outline`, `ghost`, `icon`; Größen `sm`, `md`, `lg` |
| Badge | `<span>` | Ton `neutral`, `success`, `warning`, `danger`, immer mit Wort |
| Eingabe, Auswahl | `<input>`, `<select>` mit `<label>` | Hinweis und Fehler darunter, per `aria-describedby` verbunden |
| Dialog | `<dialog>` mit `showModal()` | Fokusfalle und Esc vom Browser; Hauptaktion rechts unten, Löschen links |
| Reiter | Rollen `tablist`/`tab`/`tabpanel` | Pfeiltasten, Home/End |
| Tabelle | `<table>` mit `<caption>` (unsichtbar) | dicht, Zeilen mit Linie, waagerecht scrollbar |

Zustände eines Abrufs und einer Zustellung als Badge: läuft (`warning`), wartet auf dich (`warning`), erfolgreich
(`success`), Anmeldung nötig (`warning`), fehlgeschlagen (`danger`); wartet, zugestellt, gescheitert.

## Texte

- Du-Form, kurz, ohne Fachwörter: „Abrufen“, „Anmelden“, „Jetzt senden“; Fachbegriffe wie IMAP oder TOTP nur, wo
  sie die Person zum Einrichten braucht, mit einem Satz Erklärung.
- Jeder Text in `messages/de.json` und `messages/en.json`; Produktnamen (Abgeholt, Haben, Portale) bleiben.

## Testdaten

Screenshots nur mit ausgedachten Daten aus `scripts/screenshots.ts` (`bun run screenshots`): Konten „Amazon
privat“, „Cloudflare“, „GitHub“, „Handyvertrag“, „eBay“ mit Nummern wie `302-0000000-0000001` und `IN-10000001`.
Nie echte Rechnungen, Namen oder Kundennummern.
