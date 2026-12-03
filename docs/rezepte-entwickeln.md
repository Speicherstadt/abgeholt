---
description: Rezepte für Abgeholt entwickeln – aus der App mit deinem Agenten (MCP), im Repo mit den Skills browser-profile und recipe-author oder von Hand. API- und Browser-Rezepte, Vertrag und Regeln.
---

# Rezepte entwickeln

**Rezepte schreibt ein KI-Agent, ausführen tut sie ein Programm.** Der Agent erkundet das Portal einmal, schreibt
den Weg als Code auf und testet ihn in der App. Danach läuft das Rezept ohne KI, jeden Monat gleich.

## Zwei Arten

| Art | Wann | Wie | Vorbild |
| --- | --- | --- | --- |
| **API-Rezept** (`defineApiRecipe`) | Das Portal hat eine API, die Rechnungen als PDF liefert | `ctx.fetch` mit einem Token, das der Nutzer am Konto hinterlegt. Immer bevorzugt | [`recipes/cloudflare/`](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/cloudflare) |
| **Browser-Rezept** (`defineBrowserRecipe`) | Keine API | Playwright im Portal: `isLoggedIn`, `loginUrl`, optional `login` | [`recipes/github/`](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/github) |

## Aus der App

Ohne Repo und ohne Entwicklungsumgebung, mit der App aus dem Release ([Schnellstart](schnellstart.md)): unter
**Rezepte › Rezept erstellen**. Für Browser-Rezepte braucht das Fenster ein installiertes Chrome, Edge, Brave oder
Chromium (nicht als Flatpak oder Snap), wie die Abrufe auch.

1. **Agent verbinden:** **Einstellungen › KI und API**, **Zugang mit API-Tokens erlauben** einschalten und ein Token
   mit dem Recht **Rezepte entwickeln** anlegen (die anderen Rechte braucht es dafür nicht). Der Dialog zeigt das
   Token einmal und den fertigen Befehl für Claude Code:

    ```sh
    claude mcp add --transport http abgeholt http://localhost:4317/api/mcp --header "Authorization: Bearer abg_…"
    ```

    Danach Claude Code neu starten; `/mcp` zeigt die Werkzeuge von Abgeholt. Andere Agenten verbinden sich per
    Streamable HTTP mit derselben Adresse und demselben Header ([KI-Assistenten](ki-assistenten.md#einrichten)).
2. Den Auftrag aus dem Dialog kopieren und dem Agenten geben. Er liest mit `rezept_anleitung` den Vertrag und die
   Regeln.
3. Der Agent öffnet das Portal mit `portal_oeffnen` in einem Fenster auf deinem Rechner. **Anmelden, Captchas und
   Bestätigungen machst du selbst**, er wartet so lange und liest dann Seite und Netzwerk.
4. Er speichert das Rezept mit `rezept_speichern` und testet es mit `rezept_testen`, bis eine Rechnung als PDF ankommt.
   API-Rezepte testet er mit einem Konto, an dem du das Token eingetragen hast. Lädt ein Rezept nicht, nennt
   `rezept_speichern` den Fehler (bei Syntaxfehlern mit Zeile und Spalte) und behält den Stand davor (bei einem
   neuen Rezept: keins). Hat er eine Shell, prüft und formatiert er es vor dem Speichern wie das Repo und korrigiert,
   was Biome noch meldet, sonst scheitert der Pull Request am Lint:
   `npx @biomejs/biome@2 check --write --error-on-warnings --indent-style=space --line-width=100 recipe.ts`.
5. Das Rezept steht im Katalog unter **Eigene**. Leg ein Konto damit an und melde dich dort einmal mit **Anmelden** an
   (bei API-Rezepten: Token eintragen); dann holt es ab wie jedes andere.
6. **Für alle einreichen:** In den Details des Rezepts unter **Testen und für alle einreichen**. Abgeholt prüft vorher:
   eine README ist da, der aktuelle Stand hat einen bestandenen Testlauf, und im Rezept stehen keine persönlichen Daten
   (deine Rechnungsnummern, IBAN, E-Mail-Adressen, lange Ziffernfolgen; Funde siehst du und bestätigst sie selbst).
   Dann meldest du dich mit einem Code bei GitHub an; Abgeholt legt einen Fork an, schreibt `recipe.ts` und
   `README.md` in einem Commit und öffnet den Pull Request „Rezept: Name“ (bei einer Reparatur „Rezept Name:
   Reparatur“). Das Token ist danach verworfen. Einreichen geht nur in der Oberfläche, nie über MCP oder ein Token.

```mermaid
sequenceDiagram
  actor Du
  participant Agent as Dein Agent
  participant App as Abgeholt
  participant Portal
  Du->>Agent: „Bau ein Rezept für stadtwerke-xy.de“
  Agent->>App: portal_oeffnen
  App->>Portal: sichtbares Fenster auf deinem Rechner
  Du->>Portal: anmelden, Captcha, zweiter Faktor
  Agent->>App: portal_seite, portal_netzwerk
  Agent->>App: rezept_speichern
  loop bis eine Rechnung als PDF ankommt
    Agent->>App: rezept_testen
    App-->>Agent: Rechnungen, Proben, Fehler mit Schritt
  end
  App-->>Du: Rezept unter „Eigene“, Konto anlegen
```

Eigene Rezepte liegen im Datenordner unter `recipes/<id>/`, aufgebaut wie im Repo: `recipe.ts` importiert den Vertrag
über `../../src/recipe/contract.ts`, den Abgeholt dafür in den Datenordner legt. Erlaubt sind nur dieser Import und
Typen aus `playwright`; so lässt sich ein eigenes Rezept unverändert einreichen. Gleiche Kennung wie ein eingebautes
Rezept überdeckt dieses, etwa für eine Reparatur; gelöscht (nur in der Oberfläche, unter **Eigene**) gilt wieder
das eingebaute.

!!! warning "Ein Rezept ist Code"
    Ein eigenes Rezept läuft mit den Rechten von Abgeholt; eine Sandbox gibt es nicht. Nutze nur Rezepte, die du
    oder dein eigener Agent geschrieben hat. Rezepte anderer kommen erst nach Review und Release als eingebautes Rezept
    zu dir.

## Mit einem Agenten

Im Repo liegen zwei Skills unter `.agents/skills/` (für Claude Code auch unter `.claude/skills/`):

| Skill | Wofür |
|---|---|
| [`browser-profile`](https://github.com/Speicherstadt/abgeholt/blob/main/.agents/skills/browser-profile/SKILL.md) | Startet ein **Entwickler-Browserprofil** (Brave, Chrome, Chromium, Edge, Vivaldi; nativ, Flatpak oder macOS) mit Debug-Port 9223; der Playwright MCP aus `.mcp.json` hängt sich daran. Dort meldest du dich selbst beim Portal an |
| [`recipe-author`](https://github.com/Speicherstadt/abgeholt/blob/main/.agents/skills/recipe-author/SKILL.md) | Schreibt ein neues Rezept oder repariert ein kaputtes |

**Ein neues Rezept**, am Beispiel netcup:

1. `bun run browser` startet das Entwickler-Profil. Melde dich dort bei netcup an.
2. Sag deinem Agenten: „Schreib ein Rezept für netcup.“
3. Der Agent prüft, ob es eine API mit Rechnungen gibt. Wenn nicht, erkundet er im Profil den Weg zu den
   Rechnungen und sieht sich die Login-Seite in einem leeren Browser an. Deine Zugangsdaten sieht er nie.
4. Er schreibt `recipes/netcup/recipe.ts` und eine README, legt in Abgeholt ein Konto an, übernimmt deine
   Sitzung aus dem Profil (`bun scripts/session-from-profile.ts <Konto-ID> netcup.de`), ruft ab und prüft die
   PDFs.
5. Pull Request „Rezept: netcup“.

**Ein kaputtes Rezept reparieren:** Gib dem Agenten den Fehlerbericht des Abrufs (Protokoll in der App oder
`GET /api/v1/runs/{id}`), etwa „amazon-de 1.0.0, Schritt ‚Bestellungen lesen‘: …“. Er spielt den Weg nach,
korrigiert das Rezept, erhöht die Version und testet.

## Von Hand

```ts
import { defineBrowserRecipe } from "../../src/recipe/contract.ts";

export default defineBrowserRecipe({
  id: "beispiel-de", // gleich dem Ordnernamen
  name: "Beispiel.de",
  version: "1.0.0", // bei jeder Reparatur erhöhen
  loginUrl: "https://www.beispiel.de/login",

  async isLoggedIn({ page }) {
    await page.goto("https://www.beispiel.de/konto/rechnungen");
    return !page.url().includes("/login");
  },

  async listInvoices({ page, step }) {
    await step("Rechnungsliste öffnen", () =>
      page.goto("https://www.beispiel.de/konto/rechnungen"),
    );
    return step("Rechnungen lesen", async () => [
      // { id, date: "JJJJ-MM-TT", total: Cent, title, data: { … für download } }
    ]);
  },

  async download({ step, fetchFile }, invoice) {
    const { url } = invoice.data as { url: string };
    const file = await step("PDF herunterladen", () => fetchFile(url));
    return { bytes: file.bytes };
  },
});
```

Der Kontext eines Rezepts (`ctx`) bietet:

| | |
|---|---|
| `step(name, fn)` | Benannter Schritt; ein Fehler darin nennt Rezept, Version und Schritt |
| `log(text)` | Zeile ins Protokoll des Abrufs (ohne persönliche Daten) |
| `signal` | `AbortSignal`, wenn der Abruf abgebrochen wird |
| `secrets` | Geheimnisse des Kontos (API-Rezepte, etwa `token`) |
| `fetch` | Nur API-Rezepte |
| `page`, `context` | Nur Browser-Rezepte: eigener Tab und Kontext mit der Sitzung des Kontos |
| `fetchFile(url)` | Lädt eine URL mit der Sitzung: `{ status, contentType, bytes }` |
| `download(trigger)` | Löst einen Download im Browser aus und liefert die Datei |
| `totp()`, `hasTotp` | TOTP-Code aus dem hinterlegten Geheimnis (für `login`) |
| `mail.code({ from, subject?, pattern?, label })` | Code aus einer E-Mail: liest ihn aus dem Postfach unter Einstellungen; ohne Postfach oder ohne Mail fragt es wie `ask.code`. Erst aufrufen, wenn das Portal die Mail ausgelöst hat |
| `ask.code(label)` | Fragt den Nutzer in der App nach einem Code, etwa per SMS |

Testen: `bun run start`, Konto anlegen, abrufen, im Protokoll jeden Schritt ansehen. Dann `bun run check` und ein
Pull Request.

## Regeln

- Keine KI zur Laufzeit.
- Selektoren über Rolle und Text (`getByRole`, `getByLabel`) oder interne JSON-Endpunkte des Portals, keine
  generierten CSS-Klassen.
- Keine persönlichen Daten im Repo: keine Kundennummern, Rechnungsnummern, Namen oder Mitschnitte.
- Nur lesen: nichts bestellen, kündigen oder bestätigen.
- Captchas löst das Rezept nicht; dafür gibt es das Login-Fenster.
- Endpunkte aus einer API-Doku erst glauben, wenn ein echter Abruf sie bestätigt. Bei Cloudflare etwa liefert
  der dokumentierte PDF-Endpunkt 404, der des Dashboards funktioniert.
