<div align="center">

<h1>Deine Rechnungen? Abgeholt.</h1>

**Schluss mit dem Portal-Marathon am Monatsende.**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/rechnungen-dunkel.png">
  <img src="docs/assets/screenshots/rechnungen-hell.png" alt="Abgeholt: Rechnungen von Amazon, Cloudflare, GitHub, eBay und smartmobil mit Datum, Betrag und Stand der Weitergabe an Haben" width="900">
</picture>

Abgeholt holt deine Rechnungen aus Online-Portalen, von Amazon bis zum Mobilfunkanbieter, und reicht sie weiter,
etwa an [Haben](https://github.com/Speicherstadt/haben). Open Source, auf deinem eigenen Rechner, ohne Abo und
ohne dass deine Zugangsdaten bei einem fremden Dienst liegen.

![Status: Beta](https://img.shields.io/badge/Status-Beta-orange)
[![CI](https://github.com/Speicherstadt/abgeholt/actions/workflows/ci.yml/badge.svg)](https://github.com/Speicherstadt/abgeholt/actions/workflows/ci.yml)
[![Lizenz: AGPL-3.0](https://img.shields.io/badge/Lizenz-AGPL--3.0-blue)](LICENSE)
[![Rezepte](https://img.shields.io/badge/Rezepte-5-16a34a)](recipes/)
[![Doku](https://img.shields.io/badge/Doku-speicherstadt.org%2Fabgeholt-4f46e5?logo=zensical&logoColor=white)](https://speicherstadt.org/abgeholt/)

[Warum?](#warum-abgeholt) •
[Funktionen](#funktionen) •
[Rezepte](#rezepte) •
[Schnellstart](#schnellstart) •
[Rezepte entwickeln](#rezepte-entwickeln) •
[FAQ](#faq) •
[Dokumentation](https://speicherstadt.org/abgeholt/)

<sub>English: Abgeholt ("picked up") fetches your invoices from online portals – by API or by a headless browser
with your own session – and hands them on via file webhook, e.g. to the bookkeeping app Haben. Self-hosted,
open source, no subscription. Integrations ("recipes") are written with an AI agent and come from the community.
The app is in German.</sub>

</div>

> [!WARNING]
> **Beta:** Abgeholt ist jung. Rezepte brechen, wenn ein Portal sich ändert; dann zeigt der Abruf, in welchem
> Schritt, und ein Agent repariert das Rezept. Prüf die ersten Abrufe eines neuen Rezepts von Hand.

## Warum Abgeholt?

**Weil du nicht jeden Monat zwanzig Kundenportale abklappern willst.** 🧾

Telefon, Hosting, Amazon, eBay, Cloud-Dienste: Jede Rechnung liegt in einem anderen Portal, hinter einem anderen
Login, im Menü „Konto › Abrechnung › Belege › Herunterladen“. Dienste, die das für dich erledigen, kosten jeden
Monat und wollen dafür deine Passwörter. Abgeholt macht dasselbe auf deinem eigenen Rechner.

- **Einmal einrichten, dann läuft's**: Konto anlegen, einmal anmelden, „Abrufen“. Jede Rechnung kommt genau
  einmal, auch beim hundertsten Abruf.
- **Deine Zugänge bleiben bei dir**: Sitzungen, Tokens und (optional) Passwörter liegen verschlüsselt in deinem
  Datenordner. Kein Konto bei uns, keine Cloud dazwischen.
- **Ohne KI zur Laufzeit**: Ein Rezept spielt einen festen Weg ab, Schritt für Schritt. Das ist schnell,
  nachvollziehbar und kostet keine Tokens. Die KI hilft nur beim Schreiben und Reparieren der Rezepte.
- **Offen nach allen Seiten**: REST-API mit OpenAPI und Datei-Webhooks wie bei Paperless-ngx. Abgeholt kennt keine
  andere App, aber jede App mit Upload-Schnittstelle kann von ihm beliefert werden.

## Funktionen

| Bereich | Was Abgeholt kann |
|---|---|
| 🔌 **Rezepte** | Ein Ordner pro Portal. **API-Rezepte** nutzen die Schnittstelle des Portals mit einem Token, **Browser-Rezepte** klicken sich mit Playwright durchs Portal, headless im Hintergrund |
| 🔐 **Anmelden** | Login-Fenster mit der echten Seite des Portals (2FA, Captcha, Passkey – alles, was du sonst auch machst); Abgeholt merkt sich die Sitzung, nicht dein Passwort. Optional automatischer Login mit hinterlegten Zugangsdaten und TOTP; Codes per E-Mail liest Abgeholt aus deinem Postfach, Codes per SMS fragt die App im Dialog ab |
| 👥 **Konten** | Mehrere Konten beim selben Portal (privat und Firma), jedes mit eigener Sitzung |
| 📥 **Abrufen** | Ein Klick holt alles Neue; beim ersten Mal ein Jahr zurück, danach ab dem letzten Abruf. Schon Abgeholtes wird nie doppelt geladen |
| 🧾 **Rechnungen** | Liste mit Datum, Betrag und Portal, Vorschau von PDF und E-Rechnungs-XML, Download |
| 📤 **Weitergabe** | Datei-Webhook bei jeder neuen Rechnung (`multipart/form-data`, wie die Webhook-Aktion von Paperless-ngx), mit Platzhaltern, mehreren Zielen und Wiederholung von 1 Minute bis 24 Stunden. Vorlage für [Haben](#an-haben-weitergeben) |
| 🩺 **Fehlerbericht** | Bricht ein Rezept, nennt der Abruf Rezept, Version und Schritt – genau das, was der Agent zum Reparieren braucht |
| 🧩 **API** | REST unter `/api/v1`, Beschreibung als OpenAPI unter `/api/v1/openapi.json` |

## Rezepte

Diese Rezepte sind dabei, jedes am echten Konto getestet:

| Portal | Art | Was abgeholt wird |
|---|---|---|
| [Cloudflare](recipes/cloudflare/) | API | Rechnungen aller Konten, mit einem Token, das nur Abrechnungen lesen darf |
| [GitHub](recipes/github/) | Browser | Rechnungen aus der Zahlungshistorie, bei Erstattungen die Quittung |
| [Amazon.de](recipes/amazon-de/) | Browser | Rechnungen und Gutschriften je Bestellung |
| [eBay.de](recipes/ebay-de/) | Browser | Rechnungen gewerblicher Verkäufer, als PDF gedruckt |
| [smartmobil.de](recipes/smartmobil/) | Browser | Monatsrechnungen aus der Servicewelt |

Dein Portal fehlt? [Schreib ein Rezept](#rezepte-entwickeln) – mit einem Agenten dauert das meist keine Stunde.

## So funktioniert's

```
 Portal ──► Rezept ──► Abgeholt ──► Datei-Webhook ──► Haben, Paperless-ngx, …
          (API oder      (SQLite,      (mit Wiederholung)
           Browser)       Rechnungen)
```

1. Du legst ein **Konto** an: ein Rezept plus dein Zugang (Token oder Anmeldung im Login-Fenster).
2. **Abrufen** startet das Rezept. Browser-Rezepte laufen in einem eigenen, unsichtbaren Chromium mit der Sitzung
   des Kontos. Ist sie abgelaufen, meldet Abgeholt sich mit hinterlegten Zugangsdaten neu an oder bittet dich
   um einen Klick auf „Anmelden“.
3. Jede neue Rechnung landet als PDF oder XML in deinem Datenordner und geht an alle eingeschalteten Ziele.

## Schnellstart

Voraussetzung: [Bun](https://bun.sh/) 1.4.

```sh
git clone https://github.com/Speicherstadt/abgeholt && cd abgeholt
bun install
bunx playwright install chromium   # Browser für Browser-Rezepte
bun run build
bun run start                      # http://localhost:4317
```

Dann unter **Konten › Konto anlegen** ein Rezept wählen, anmelden bzw. Token eintragen und **Abrufen**.

Abgeholt hört nur auf 127.0.0.1 und hat keine eigene Anmeldung. Daten liegen in `data/`: Datenbank, Rechnungen,
und – verschlüsselt mit dem Schlüssel `data/secret.key` – Sitzungen, Tokens und Zugangsdaten.

| Einstellung | Wofür |
|---|---|
| `ABGEHOLT_DATA`, `ABGEHOLT_RECIPES`, `ABGEHOLT_PORT` | Datenordner, Rezepte, Port (Vorgabe 4317) |
| `ABGEHOLT_BROWSER` | Pfad zu Chrome oder Brave statt des Chromiums von Playwright |
| `ABGEHOLT_HEADFUL=1` | Abrufe sichtbar laufen lassen, zur Fehlersuche |

## An Haben weitergeben

Unter **Weitergabe › Haben anbinden** Adresse und Token eintragen. In Haben legst du unter **Einstellungen ›
KI-Assistenten und API** ein Token nur mit dem Recht „Belege anlegen“ (`belege:anlegen`) an.

| Einstellung | Wert |
| --- | --- |
| URL | `https://<haben>/api/v1/belege` |
| Header | `Authorization: Bearer <Token>` |
| Datei-Feld | `datei` |
| `externalSource` | `abgeholt` |
| `externalId` | `{{recipe}}:{{invoice_id}}` |
| `dateiname` | `{{recipe}} {{date}} {{invoice_id}}` |

Die Rechnungen landen in Haben unter **Belege** als „Zu prüfen“; E-Rechnungen liest Haben direkt, PDFs auf Wunsch
per KI. Haben legt jede Datei und jede Referenz nur einmal an – erneutes Senden ist gefahrlos.

Andere Ziele gehen genauso: URL, Header, Datei-Feld und Parameter sind frei, mit den Platzhaltern `{{recipe}}`,
`{{recipe_name}}`, `{{account}}`, `{{invoice_id}}`, `{{date}}`, `{{title}}` und `{{filename}}`.

## Rezepte entwickeln

**Das Besondere an Abgeholt: Rezepte schreibt ein KI-Agent, aber ausführen tut sie ein Programm.** Der Agent
erkundet das Portal einmal, schreibt den Weg als Code auf und testet ihn in der App. Danach läuft das Rezept
ohne KI, jeden Monat gleich.

| Art | Wann | Wie |
| --- | --- | --- |
| **API-Rezept** (`defineApiRecipe`) | Das Portal hat eine API mit Rechnungen als PDF | `ctx.fetch` mit einem Token, das der Nutzer am Konto hinterlegt. Immer bevorzugt. Vorbild: [`recipes/cloudflare/`](recipes/cloudflare/) |
| **Browser-Rezept** (`defineBrowserRecipe`) | Keine API | Playwright im Portal: `isLoggedIn`, `loginUrl`, optional `login`. Vorbild: [`recipes/github/`](recipes/github/) |

### Mit einem Agenten (empfohlen)

Im Repo liegen zwei Skills für Claude Code und andere Agenten, die Skills lesen (`.agents/skills/`):

| Skill | Wofür |
|---|---|
| [`browser-profile`](.agents/skills/browser-profile/SKILL.md) | Startet ein **Entwickler-Browserprofil** (Brave, Chrome, Chromium, Edge, Vivaldi; nativ, Flatpak oder macOS) mit Debug-Port 9223 und hängt den Playwright MCP daran. Dort meldest du dich selbst beim Portal an |
| [`recipe-author`](.agents/skills/recipe-author/SKILL.md) | Schreibt ein neues Rezept oder repariert ein kaputtes: API prüfen, Portal erkunden, Rezept schreiben, in der App testen, Pull Request |

So sieht das aus:

1. `bun run browser` startet das Entwickler-Profil. Melde dich dort beim Portal an.
2. Sag deinem Agenten: **„Schreib ein Rezept für netcup.“**
3. Der Agent prüft, ob es eine API gibt. Wenn nicht, erkundet er im Profil den Weg zu den Rechnungen, schaut
   sich die Login-Seite in einem leeren Browser an (er sieht deine Zugangsdaten nie), schreibt
   `recipes/netcup/recipe.ts` und eine README mit den Voraussetzungen.
4. Er legt in Abgeholt ein Konto an, übernimmt deine Sitzung aus dem Profil
   (`bun scripts/session-from-profile.ts <Konto-ID> netcup.de`), ruft ab und prüft die PDFs.
5. Pull Request „Rezept: netcup“ – fertig.

**Reparieren** geht genauso: „Das Amazon-Rezept bricht im Schritt ‚Bestellungen lesen‘.“ Der Agent spielt den
Weg nach, passt das Rezept an, erhöht die Version und testet.

### Von Hand

1. `recipes/<id>/recipe.ts` nach einem der Vorbilder anlegen, `README.md` daneben (Voraussetzungen, „Zuletzt
   geprüft“). Der Vertrag steht in [`src/recipe/contract.ts`](src/recipe/contract.ts).
2. `listInvoices` liefert `{ id, date, total?, title?, data }`, `download` das PDF oder XML. Jeder Schritt bekommt
   mit `ctx.step("…")` einen Namen, damit ein Fehler sagt, wo es bricht.
3. `bun run start`, Konto anlegen, abrufen, im Protokoll jeden Schritt ansehen. Dann `bun run check` und ein Pull
   Request.

**Regeln:** keine KI zur Laufzeit · Selektoren über Rolle und Text oder interne JSON-Endpunkte · keine
persönlichen Daten im Repo · nur lesen, nie bestellen oder kündigen · Captchas löst das Rezept nicht, dafür gibt
es das Login-Fenster.

## Abgeholt und die Alternativen

| | Was es ist | Abgeholt |
|---|---|---|
| Rechnungs-Abholdienste wie GetMyInvoices | Cloud-Dienst im Abo; deine Portal-Zugänge liegen beim Anbieter | Läuft bei dir, kostenlos, Zugänge verschlüsselt in deinem Datenordner |
| Rechnungen per E-Mail | Kommen von selbst, aber nicht von jedem Portal; viele schicken nur „Ihre Rechnung ist da“ mit Link | Holt sie dort, wo sie wirklich liegen. Für die per E-Mail hat Haben einen eigenen [E-Mail-Import](https://haben.app/belege.html#belege-per-e-mail) |
| Von Hand | Jeden Monat einloggen, klicken, herunterladen, umbenennen, hochladen | Einmal einrichten |

## FAQ

<details>
<summary><b>Was kostet Abgeholt?</b></summary>

Nichts (AGPL). Es läuft auf deinem Rechner oder Server; Kosten für KI fallen nur beim Schreiben von Rezepten an,
nicht beim Abrufen.
</details>

<details>
<summary><b>Muss ich Abgeholt mein Passwort geben?</b></summary>

Nein. Standard ist das Login-Fenster: Du meldest dich auf der echten Seite des Portals an, Abgeholt speichert nur
die Sitzung. Erst wenn du willst, dass es sich nach Ablauf der Sitzung selbst neu anmeldet, hinterlegst du
Zugangsdaten und das TOTP-Geheimnis – verschlüsselt, und die API gibt sie nie wieder heraus.
</details>

<details>
<summary><b>Was passiert, wenn ein Portal seine Seite umbaut?</b></summary>

Dann bricht der Abruf in einem benannten Schritt, etwa „Rezept amazon-de 1.0.0, Schritt ‚Bestellungen lesen‘“. Mit
diesem Fehlerbericht repariert ein Agent das Rezept über den Skill `recipe-author`. API-Rezepte brechen
deutlich seltener; deshalb sind sie immer erste Wahl.
</details>

<details>
<summary><b>Läuft das auch auf einem Server ohne Bildschirm?</b></summary>

Die Abrufe ja, sie laufen headless. Nur das Login-Fenster braucht einen Bildschirm: Melde dich auf deinem Rechner
an und übertrag die Sitzung (`PUT /api/v1/accounts/{id}/session`), oder hinterleg Zugangsdaten für den
automatischen Login.
</details>

<details>
<summary><b>Ist das erlaubt?</b></summary>

Du holst deine eigenen Rechnungen aus deinen eigenen Konten, so wie du es von Hand tun würdest. Die
Nutzungsbedingungen der Portale gelten trotzdem; manche schließen automatisierte Zugriffe aus. Lies sie für die
Portale, die du nutzt.
</details>

<details>
<summary><b>Brauche ich Haben?</b></summary>

Nein. Abgeholt kennt keine andere App: Die Rechnungen liegen in deinem Datenordner und in der App, und der
Datei-Webhook liefert an jedes Ziel mit Upload-Schnittstelle. Mit Haben ist es nur besonders einfach.
</details>

## Entwickeln

```sh
bun run dev                # Server mit --watch und Vite auf http://localhost:5173
bun run check              # Typen, Biome, Vitest, Build
bun run browser            # Entwickler-Browserprofil mit Debug-Port 9223
```

TypeScript mit Bun, Hono mit `@hono/zod-openapi`, SQLite mit Drizzle, Playwright; die Oberfläche ist Solid 2 mit
Tailwind, ohne Komponentenbibliothek, auf Deutsch und Englisch mit Paraglide JS (`messages/`). Für Solid-Code gilt die Referenz in [`docs/solid-2.0/`](docs/solid-2.0/),
nicht das Gedächtnis eines Agenten. Der Plan steht in [`docs/plan.md`](docs/plan.md), Hinweise für Agenten in
[`CLAUDE.md`](CLAUDE.md).

## Lizenz

[AGPL-3.0](LICENSE)
