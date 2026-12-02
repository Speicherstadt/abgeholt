---
description: Abgeholt installieren und starten, das erste Konto anlegen und Rechnungen abrufen. Mit allen Einstellungen.
---

# Schnellstart

## Als App

Unter [Releases](https://github.com/Speicherstadt/abgeholt/releases/latest) die Datei für dein System laden
(`abgeholt-linux-x64`, `abgeholt-windows-x64.exe`, `abgeholt-darwin-arm64` …) und einmal installieren:

```sh
chmod +x abgeholt-linux-x64          # unter Linux und macOS
./abgeholt-linux-x64 install         # Windows: abgeholt-windows-x64.exe install
```

Das kopiert Abgeholt an einen festen Ort, startet es ab jetzt beim Anmelden, legt einen Eintrag im Startmenü an und
öffnet die Oberfläche als eigenes Fenster, ohne Adressleiste und mit eigenem Symbol in der Taskleiste. Dafür reicht
jedes Chrome, Edge, Brave oder Chromium, unter Linux auch als Flatpak; ohne einen davon öffnet sich ein Tab im
Browser. Unter **Einstellungen › Darstellung und Sprache › Öffnen als** stellst du das um. Die Oberfläche liegt
immer unter <http://localhost:4317>; `abgeholt oeffnen` öffnet sie und startet Abgeholt, falls es nicht läuft.
`abgeholt uninstall` nimmt das zurück; deine Daten bleiben.

Für die Portale braucht Abgeholt ein installiertes **Google Chrome, Microsoft Edge, Brave oder Chromium** (nicht
als Flatpak oder Snap). Die Datei ist für Windows und macOS noch nicht signiert: Beim ersten Start warnt das System.

## Aus dem Quellcode

Voraussetzung: [Bun](https://bun.sh/) 1.4 und Git.

```sh
git clone https://github.com/Speicherstadt/abgeholt && cd abgeholt
bun install
bunx playwright install chromium   # Browser für Browser-Rezepte, falls kein Chrome installiert ist
bun run build
bun run start                      # http://localhost:4317
```

`bun run app` baut die App als eine Datei nach `out/`.

## Das erste Konto

1. **Konten › Konto anlegen**, ein [Rezept](rezepte.md) wählen und einen Namen vergeben.
2. Bei einem **API-Rezept** das Token eintragen; wie du es anlegst, steht beim Rezept unter „Voraussetzungen“.
   Bei einem **Browser-Rezept** speichern und dann **Anmelden** klicken: Es öffnet sich die Login-Seite des
   Portals ([Anmelden](anmelden.md)).
3. **Abrufen.** Der erste Abruf geht ein Jahr zurück, jeder weitere ab dem letzten erfolgreichen Abruf (mit 31
   Tagen Überlappung, für verspätete Rechnungen). Unter **Protokoll** siehst du jeden Schritt.
4. Unter **Rechnungen** liegen sie dann zum Ansehen und Herunterladen; unter **Weitergabe** schickst du sie
   [an Haben oder eine andere App](weitergabe.md).

![Konten in Abgeholt: Amazon, Cloudflare, GitHub, Handyvertrag und eBay mit Anmeldung, letztem Abruf und Ergebnis](assets/screenshots/konten-hell.png#only-light)
![Konten in Abgeholt, dunkles Design](assets/screenshots/konten-dunkel.png#only-dark)

## Daten und Sicherheit

Abgeholt hört nur auf 127.0.0.1 und hat keine eigene Anmeldung; Anfragen von fremden Webseiten (anderer Host oder
Origin) lehnt es ab. Alle Daten liegen im Datenordner: aus dem Quellcode `data/`, als App
`~/.local/share/abgeholt` (Linux), `%LOCALAPPDATA%\Abgeholt` (Windows) bzw.
`~/Library/Application Support/Abgeholt` (macOS). Die Tabelle nennt die Pfade darin:

| Datei | Inhalt |
|---|---|
| `data/abgeholt.db` | SQLite: Konten, Abrufe, Rechnungen, Webhook-Ziele, Zustellungen |
| `data/invoices/<rezept>/` | Die Rechnungen als PDF oder XML |
| `data/secret.key` | Schlüssel, mit dem Sitzungen, Tokens, Zugangsdaten und Webhook-Header (AES-GCM) in der Datenbank verschlüsselt sind |

Sichere `data/` als Ganzes; ohne `secret.key` sind die gespeicherten Zugänge verloren, die Rechnungen nicht.

## Einstellungen

| Umgebungsvariable | Vorgabe | Wofür |
|---|---|---|
| `ABGEHOLT_DATA` | `./data` | Datenordner |
| `ABGEHOLT_RECIPES` | `./recipes` | Ordner mit den Rezepten |
| `ABGEHOLT_PORT` | `4317` | Port |
| `ABGEHOLT_HOST` | `127.0.0.1` | Adresse; die API hat keine Anmeldung, also nur lokal |
| `ABGEHOLT_BROWSER` | – | Pfad zu Chrome oder Brave statt des Chromiums von Playwright |
| `ABGEHOLT_HEADFUL` | – | `1`: Abrufe sichtbar laufen lassen, zur Fehlersuche |
| `ABGEHOLT_CDP` | – | Nur zum Entwickeln: einen laufenden Browser mit Remote-Debugging nutzen |
