---
description: Rezepte für Abgeholt entwickeln – mit einem KI-Agenten und den Skills browser-profile und recipe-author oder von Hand. API- und Browser-Rezepte, Vertrag und Regeln.
---

# Rezepte entwickeln

**Rezepte schreibt ein KI-Agent, ausführen tut sie ein Programm.** Der Agent erkundet das Portal einmal, schreibt
den Weg als Code auf und testet ihn in der App. Danach läuft das Rezept ohne KI, jeden Monat gleich.

## Zwei Arten

| Art | Wann | Wie | Vorbild |
| --- | --- | --- | --- |
| **API-Rezept** (`defineApiRecipe`) | Das Portal hat eine API, die Rechnungen als PDF liefert | `ctx.fetch` mit einem Token, das der Nutzer am Konto hinterlegt. Immer bevorzugt | [`recipes/cloudflare/`](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/cloudflare) |
| **Browser-Rezept** (`defineBrowserRecipe`) | Keine API | Playwright im Portal: `isLoggedIn`, `loginUrl`, optional `login` | [`recipes/github/`](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/github) |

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
  id: "beispiel-de",            // gleich dem Ordnernamen
  name: "Beispiel.de",
  version: "1.0.0",             // bei jeder Reparatur erhöhen
  loginUrl: "https://www.beispiel.de/login",

  async isLoggedIn({ page }) {
    await page.goto("https://www.beispiel.de/konto/rechnungen");
    return !page.url().includes("/login");
  },

  async listInvoices({ page, step }, { since }) {
    await step("Rechnungsliste öffnen", () => page.goto("https://www.beispiel.de/konto/rechnungen"));
    return step("Rechnungen lesen", async () => [
      // { id, date: "JJJJ-MM-TT", total: Cent, title, data: { … für download } }
    ]);
  },

  async download({ step, fetchFile }, invoice) {
    const file = await step("PDF herunterladen", () => fetchFile((invoice.data as { url: string }).url));
    return { bytes: file.bytes };
  },
});
```

Der Kontext eines Rezepts (`ctx`) bietet:

| | |
|---|---|
| `step(name, fn)` | Benannter Schritt; ein Fehler darin nennt Rezept, Version und Schritt |
| `log(text)` | Zeile ins Protokoll des Abrufs (ohne persönliche Daten) |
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
