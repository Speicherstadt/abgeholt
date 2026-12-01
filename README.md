# Abgeholt

Holt Rechnungen aus Online-Portalen und gibt sie über offene Schnittstellen weiter. Läuft bei dir, mit
deinem eigenen Browserprofil. Integrationen („Rezepte“) kommen aus der Community.

- **Rezepte:** ein Ordner pro Portal unter `recipes/`. API-Rezepte nutzen die API des Portals mit einem
  Token, Browser-Rezepte klicken sich per Playwright durchs Portal, headless im Hintergrund. Zur Laufzeit
  ohne KI. Dabei: Cloudflare (API), GitHub, Amazon.de, eBay.de, smartmobil.de (Browser).
- **Anmelden:** Standard ist ein Login-Fenster mit der echten Seite des Portals; Abgeholt merkt sich
  danach die Sitzung (verschlüsselt, pro Konto), nicht dein Passwort. Optional meldet es sich mit
  hinterlegten Zugangsdaten und TOTP selbst neu an. Codes per SMS oder E-Mail fragt die App ab.
- **App:** Konten anlegen, Rechnungen abrufen, anzeigen und herunterladen. Bereits Abgeholtes wird nicht
  erneut geladen.
- **Weitergabe:** bei jeder neuen Rechnung ein `multipart/form-data`-POST mit der Datei an frei
  einstellbare Ziele (wie die Webhook-Aktion von Paperless-ngx), mit Wiederholung bei Fehlern. Für
  [Haben](https://haben.app/) gibt es eine Vorlage.

## Starten

Voraussetzung: [Bun](https://bun.sh/) 1.4.

```sh
bun install
bunx playwright install chromium   # Browser für Browser-Rezepte
bun run build
bun run start                      # http://localhost:4317
```

Abgeholt hört nur auf 127.0.0.1 und hat keine eigene Anmeldung. Daten liegen in `data/` (Datenbank,
Rechnungen, Sitzungen und Zugangsdaten verschlüsselt mit dem Schlüssel `data/secret.key`). Einstellungen:
`ABGEHOLT_DATA`, `ABGEHOLT_RECIPES`, `ABGEHOLT_PORT`, `ABGEHOLT_BROWSER` (Pfad zu Chrome/Brave statt
Playwrights Chromium), `ABGEHOLT_HEADFUL=1` (Abrufe sichtbar, zur Fehlersuche).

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

## Rezepte entwickeln

Es gibt zwei Arten von Rezepten. Beide liegen in einem eigenen Ordner unter `recipes/<id>/` mit
`recipe.ts` und `README.md` und erfüllen den Vertrag in `src/recipe/contract.ts`.

| Art | Wann | Wie |
| --- | --- | --- |
| **API-Rezept** (`defineApiRecipe`) | Das Portal hat eine API mit Rechnungen | `ctx.fetch` mit einem Token, das der Nutzer am Konto hinterlegt (`secrets`). Immer bevorzugt. |
| **Browser-Rezept** (`defineBrowserRecipe`) | Keine API | Playwright im Portal: `isLoggedIn`, `loginUrl`, optional `login`; Abgeholt startet den Browser headless mit der Sitzung des Kontos. |

Beide liefern `listInvoices` (Liste mit `id`, `date`, `total` in Cent …) und `download` (PDF oder
E-Rechnungs-XML). Jeder Schritt bekommt mit `ctx.step("…")` einen Namen, damit ein Fehler sagt, wo es
bricht. Zur Laufzeit gibt es keine KI; keine persönlichen Daten ins Repo.

**Mit einem Agenten** (Claude Code o. Ä.): den Skill `recipe-author` aufrufen, etwa „Schreib ein Rezept für
Beispiel.de“. Er prüft, ob es eine API gibt, erkundet sonst das Portal im Entwickler-Browserprofil
(`bun run browser`, dort meldest du dich selbst an), schreibt das Rezept und testet es in der App.
Die Schritte stehen in `.agents/skills/recipe-author/SKILL.md`, auch zum Nachlesen ohne Agent.

**Von Hand:**

1. `recipes/<id>/recipe.ts` nach dem Muster von `recipes/cloudflare/` (API) bzw. `recipes/github/`
   (Browser) anlegen, `README.md` mit Voraussetzungen und „Zuletzt geprüft“ daneben.
2. `bun run build && bun run start`, unter <http://localhost:4317> ein Konto mit dem Rezept anlegen,
   anmelden bzw. Token eintragen, „Abrufen“. Das Protokoll zeigt jeden Schritt.
3. `bun run check`, dann ein Pull Request „Rezept: <Portal>“.

Bricht ein Rezept später, steht im Protokoll des Abrufs Rezept, Version und Schritt; damit repariert
der Skill es (Version erhöhen, testen, Pull Request).

## Entwickeln

```sh
bun run dev                # Server mit --watch und Vite auf http://localhost:5173
bun run check              # Typen, Biome, Vitest, Build
bun run browser            # Entwickler-Browserprofil mit Debug-Port 9223 für den Agenten
```

REST-API unter `/api/v1`, Beschreibung als OpenAPI unter `/api/v1/openapi.json`. Neue Rezepte: Skill
`recipe-author` in `.agents/skills/`.

Die Nutzungsbedingungen der Portale gelten auch für automatisierte Abrufe deiner eigenen Rechnungen.

## Lizenz

AGPL-3.0
