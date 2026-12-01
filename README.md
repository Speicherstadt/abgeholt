# Abgeholt

Holt Rechnungen aus Online-Portalen und gibt sie über offene Schnittstellen weiter. Läuft bei dir, mit
deinem eigenen Browserprofil. Integrationen („Rezepte“) kommen aus der Community.

- **Rezepte:** ein Ordner pro Portal unter `recipes/`. API-Rezepte nutzen die API des Portals mit einem
  Token, Browser-Rezepte klicken sich per Playwright durch dein angemeldetes Browserprofil. Zur Laufzeit
  ohne KI.
- **App:** Konten anlegen, Rechnungen abrufen, anzeigen und herunterladen. Bereits Abgeholtes wird nicht
  erneut geladen.
- **Weitergabe:** bei jeder neuen Rechnung ein `multipart/form-data`-POST mit der Datei an frei
  einstellbare Ziele (wie die Webhook-Aktion von Paperless-ngx), mit Wiederholung bei Fehlern. Für
  [Haben](https://haben.app/) gibt es eine Vorlage.

## Starten

Voraussetzung: [Bun](https://bun.sh/) 1.4.

```sh
bun install
bun run build
bun run start              # http://localhost:4317
bun run browser            # eigenes Browserprofil mit Debug-Port 9223 (Brave, Chrome, Chromium, Edge)
```

Im Browserprofil meldest du dich selbst bei den Portalen an. Abgeholt hört nur auf 127.0.0.1 und hat keine
eigene Anmeldung. Daten liegen in `data/` (Datenbank, Rechnungen, Schlüssel für die verschlüsselten
Geheimnisse); andere Orte über `ABGEHOLT_DATA`, `ABGEHOLT_RECIPES`, `ABGEHOLT_PORT`.

## An Haben weitergeben

Unter **Weitergabe › Haben anbinden** Adresse und Token eintragen. In Haben unter **Einstellungen › KI-Assistenten
und API** ein Token nur mit dem Recht „Belege anlegen“ (`belege:anlegen`) anlegen.

| Einstellung | Wert |
| --- | --- |
| URL | `https://<haben>/api/v1/belege` |
| Header | `Authorization: Bearer <Token>` |
| Datei-Feld | `datei` |
| `externalSource` | `abgeholt` |
| `externalId` | `{{recipe}}:{{invoice_id}}` |
| `dateiname` | `{{recipe}} {{date}} {{invoice_id}}` |

Haben legt jede Datei und jede Referenz nur einmal an; erneutes Senden ist gefahrlos.

## Entwickeln

```sh
bun run dev                # Server mit --watch und Vite auf http://localhost:5173
bun run check              # Typen, Biome, Vitest, Build
```

REST-API unter `/api/v1`, Beschreibung als OpenAPI unter `/api/v1/openapi.json`. Neue Rezepte: Skill
`recipe-author` in `.agents/skills/`.

Die Nutzungsbedingungen der Portale gelten auch für automatisierte Abrufe deiner eigenen Rechnungen.

## Lizenz

AGPL-3.0
