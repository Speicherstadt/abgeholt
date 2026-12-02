<div align="center">

<h1>Deine Rechnungen? Abgeholt.</h1>

**Schluss mit dem Portal-Marathon am Monatsende.**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/rechnungen-dunkel.png">
  <img src="docs/assets/screenshots/rechnungen-hell.png" alt="Abgeholt: Rechnungen von Amazon, Cloudflare, GitHub, eBay und smartmobil mit Suche, Filtern, Betrag und Stand der Weitergabe an Haben" width="900">
</picture>

Abgeholt holt deine Rechnungen aus Online-Portalen, von Amazon bis zum Mobilfunkanbieter, und reicht sie weiter,
etwa ins Dokumentenarchiv [Belegt](https://belegt.store/) oder in die Buchhaltung [Haben](https://haben.app/). Open Source, auf deinem eigenen Rechner, ohne Abo und
ohne dass deine Zugangsdaten bei einem fremden Dienst liegen.

![Status: In Entwicklung](https://img.shields.io/badge/Status-In%20Entwicklung-d0683f)
[![CI](https://github.com/Speicherstadt/abgeholt/actions/workflows/ci.yml/badge.svg)](https://github.com/Speicherstadt/abgeholt/actions/workflows/ci.yml)
[![Lizenz: AGPL-3.0](https://img.shields.io/badge/Lizenz-AGPL--3.0-blue)](LICENSE)
[![Rezepte](https://img.shields.io/badge/Rezepte-14-16a34a)](recipes/)
[![Doku](https://img.shields.io/badge/Doku-speicherstadt.org%2Fabgeholt-4f46e5?logo=zensical&logoColor=white)](https://speicherstadt.org/abgeholt/)
[![Demo](https://img.shields.io/badge/Demo-speicherstadt.org%2Fabgeholt%2Fdemo-16a34a)](https://speicherstadt.org/abgeholt/demo/)

[Warum?](#warum-abgeholt) •
[Funktionen](#funktionen) •
[Rezepte](#rezepte) •
[Schnellstart](#schnellstart) •
[Rezepte entwickeln](#rezepte-entwickeln) •
[FAQ](#faq) •
[Dokumentation](https://speicherstadt.org/abgeholt/) •
[Entwicklung](#entwicklung)

🖱️ **[Demo ausprobieren](https://speicherstadt.org/abgeholt/demo/)**: mit Beispieldaten, im Browser, ohne Installation •
🖼️ **[Rundgang in Bildern](https://speicherstadt.org/abgeholt/#rundgang)**: Konten, Rechnungen, Weitergabe und Rezepte

<sub>English: Abgeholt ("picked up") fetches your invoices from online portals – by API or by a headless browser
with your own session – and hands them on via file webhook, e.g. to the document archive Belegt or the bookkeeping app Haben. Self-hosted,
open source, no subscription. Integrations ("recipes") are written with an AI agent and come from the community.
The app is in German and English; the [documentation](https://speicherstadt.org/abgeholt/) is in German. Try the [demo](https://speicherstadt.org/abgeholt/demo/) in your browser.</sub>

</div>

> [!WARNING]
> **In Entwicklung:** Abgeholt ist jung. Rezepte brechen, wenn ein Portal sich ändert; dann zeigt der Abruf, in welchem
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
- **Offen nach allen Seiten**: REST-API mit OpenAPI und Datei-Webhooks. Fertige Vorlagen für das Dokumentenarchiv
  [Belegt](https://belegt.store/) und die Buchhaltung [Haben](https://haben.app/); jede andere App mit
  Upload-Schnittstelle, etwa Paperless-ngx, lässt sich genauso beliefern.

## Funktionen

| Bereich | Was Abgeholt kann |
|---|---|
| 🔌 **Rezepte** | Ein Ordner pro Portal. **API-Rezepte** nutzen die Schnittstelle des Portals mit einem Token, **Browser-Rezepte** klicken sich mit Playwright durchs Portal, headless im Hintergrund |
| 🔐 **Anmelden** | Login-Fenster mit der echten Seite des Portals (2FA, Captcha, Passkey – alles, was du sonst auch machst); Abgeholt merkt sich die Sitzung, nicht dein Passwort. Optional automatischer Login mit hinterlegten Zugangsdaten und TOTP; Codes per E-Mail liest Abgeholt aus deinem Postfach, Codes per SMS fragt die App im Dialog ab |
| 👥 **Konten** | Mehrere Konten beim selben Portal (privat und Firma), jedes mit eigener Sitzung |
| 📥 **Abrufen** | Ein Klick holt alles Neue; beim ersten Mal ein Jahr zurück, danach ab dem letzten erfolgreichen Abruf mit einem Monat Überlappung. Schon Abgeholtes wird nie doppelt geladen. Auf Wunsch täglich von selbst, mit Meldung am Desktop, wenn ein Konto dich braucht |
| 💻 **App** | Eine Datei für Linux, Windows und macOS: einmal `install`, dann startet Abgeholt beim Anmelden; die Oberfläche öffnet als eigenes Fenster oder im Browser |
| 🧾 **Rechnungen** | Liste mit Datum, Betrag und Portal, Vorschau von PDF und E-Rechnungs-XML, Download |
| 📤 **Weitergabe** | Datei-Webhook bei jeder neuen Rechnung (`multipart/form-data`) mit fertigen Vorlagen für Belegt und Haben, mit Platzhaltern, mehreren Zielen und Wiederholung von 1 Minute bis 24 Stunden. Vorlage für [Haben](#an-haben-weitergeben) |
| 🩺 **Fehlerbericht** | Bricht ein Rezept, nennt der Abruf Rezept, Version und Schritt – genau das, was der Agent zum Reparieren braucht |
| 🤖 **KI-Assistenten** | MCP-Server unter `/api/mcp` wie in Haben: „Hol alle neuen Rechnungen“ aus Claude Code oder Claude Desktop, mit API-Tokens und Rechten ([Doku](https://speicherstadt.org/abgeholt/ki-assistenten.html)) |
| 🧪 **Eigene Rezepte** | Fehlt ein Portal, baut dein Agent das Rezept mit dir aus der App: Fenster öffnen, du meldest dich an, er schreibt und testet ([Doku](https://speicherstadt.org/abgeholt/rezepte-entwickeln.html#aus-der-app)) |
| 🧩 **API** | REST unter `/api/v1`, Beschreibung als OpenAPI unter `/api/v1/openapi.json`; mit API-Token auch von anderen Programmen |

## Rezepte

Diese Rezepte sind dabei, jedes am echten Konto getestet:

| Portal | Art | Was abgeholt wird |
|---|---|---|
| [Cloudflare](recipes/cloudflare/) | API | Rechnungen aller Konten, mit einem Token, das nur Abrechnungen lesen darf |
| [GitHub](recipes/github/) | Browser | Rechnungen aus der Zahlungshistorie, bei Erstattungen die Quittung |
| [Amazon.de](recipes/amazon-de/) | Browser | Rechnungen und Gutschriften je Bestellung |
| [eBay.de](recipes/ebay-de/) | Browser | Rechnungen gewerblicher Verkäufer, als PDF gedruckt |
| [smartmobil.de](recipes/smartmobil/) | Browser | Monatsrechnungen aus der Servicewelt |
| [Google](recipes/google/) | Browser | Rechnungen aus dem Zahlungscenter: Google One mit Gemini, Play, Store |
| [Claude](recipes/claude/) | Browser | Rechnungen des Claude-Abos (Pro, Max) |
| [AliExpress](recipes/aliexpress/) | Browser | Beleg jeder bezahlten Bestellung mit Zahlung, Steuern und Zoll, als PDF gedruckt |
| [Temu](recipes/temu/) | Browser | Quittung jeder bezahlten Bestellung, als PDF gedruckt |
| [Bambu Lab](recipes/bambulab/) | Browser | Rechnungen und Gutschriften aus dem EU Store |
| [Tesla](recipes/tesla/) | Browser | Anzahlungs- und Abschlussrechnung, Gutschrift, Abo-Rechnungen je Fahrzeug |
| [CHECK24](recipes/check24/) | Browser | Versicherungsschein und Beitragsrechnung der Kfz-Versicherung, Rechnungen und Abschläge für Strom und Gas |
| [ddownload](recipes/ddownload/) | Browser | Rechnungen der Premium-Käufe |
| [Bitwarden](recipes/bitwarden/) | API | Rechnungen des Abos, mit dem persönlichen API-Schlüssel (ohne Master-Passwort) |

Dein Portal fehlt? Unter **Rezepte › Rezept erstellen** baut es dein Agent mit dir ([Rezepte entwickeln](#rezepte-entwickeln)), meist in ein paar Minuten.

## Screenshots

<table>
  <tr>
    <td width="50%"><a href="docs/assets/screenshots/konten-hell.png?raw=true"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/konten-dunkel.png"><img src="docs/assets/screenshots/konten-hell.png" alt="Konten in Abgeholt: Amazon, Cloudflare, GitHub, Handyvertrag und eBay mit Anmeldung, letztem Abruf und Ergebnis, je Zeile Symbole für den nächsten Schritt"></picture></a><br><sub><b>Konten</b>: Anmeldung, letzter Abruf und der nächste Schritt je Portal</sub></td>
    <td width="50%"><a href="docs/assets/screenshots/rechnungen-hell.png?raw=true"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/rechnungen-dunkel.png"><img src="docs/assets/screenshots/rechnungen-hell.png" alt="Rechnungen in Abgeholt mit Suche, Filter nach Konto und Monat, Summen und Stand der Weitergabe an Haben"></picture></a><br><sub><b>Rechnungen</b>: suchen, filtern, ansehen, herunterladen</sub></td>
  </tr>
  <tr>
    <td width="50%"><a href="docs/assets/screenshots/weitergabe-hell.png?raw=true"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/weitergabe-dunkel.png"><img src="docs/assets/screenshots/weitergabe-hell.png" alt="Weitergabe in Abgeholt: Ziel Haben und die Zustellungen mit Stand und letzter Antwort"></picture></a><br><sub><b>Weitergabe</b>: Haben anbinden, Zustellungen im Blick</sub></td>
    <td width="50%"><a href="docs/assets/screenshots/rezepte-hell.png?raw=true"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/rezepte-dunkel.png"><img src="docs/assets/screenshots/rezepte-hell.png" alt="Rezepte in Abgeholt als Katalog: Suche, Filter und eine Karte je Portal"></picture></a><br><sub><b>Rezepte</b>: Katalog mit Suche; fehlt ein Portal, baut es dein Agent</sub></td>
  </tr>
</table>

<sub>Mit ausgedachten Beispieldaten (`bun run screenshots`).</sub>

## So funktioniert's

```mermaid
flowchart LR
  Portal["🌐 Portal<br/>Amazon, Tesla, Cloudflare …"] -->|"API oder Browser"| Rezept["📜 Rezept"]
  Rezept --> App["📥 Abgeholt<br/>Rechnungen im Datenordner"]
  App -->|"Datei-Webhook,<br/>mit Wiederholung"| Ziele["🗄️ Belegt, 📒 Haben<br/>oder jede App mit Upload"]
  Du(["👤 du"]) -.->|"einmal anmelden"| Portal
  Agent(["🤖 dein Agent"]) -.->|"schreibt und repariert"| Rezept
```

1. Du legst ein **Konto** an: ein Rezept plus dein Zugang (Token oder Anmeldung im Login-Fenster).
2. **Abrufen** startet das Rezept. Browser-Rezepte laufen in einem eigenen, unsichtbaren Browser (Chrome, Edge, Brave oder Chromium) mit der Sitzung
   des Kontos. Ist sie abgelaufen, meldet Abgeholt sich mit hinterlegten Zugangsdaten neu an oder bittet dich
   um einen Klick auf „Anmelden“.
3. Jede neue Rechnung landet als PDF oder XML in deinem Datenordner und geht an alle eingeschalteten Ziele.

## Abgeholt und die Alternativen

| | Was es ist | Abgeholt |
|---|---|---|
| Rechnungs-Abholdienste wie GetMyInvoices | Cloud-Dienst im Abo; deine Portal-Zugänge liegen beim Anbieter | Läuft bei dir, kostenlos, Zugänge verschlüsselt in deinem Datenordner |
| Rechnungen per E-Mail | Kommen von selbst, aber nicht von jedem Portal; viele schicken nur „Ihre Rechnung ist da“ mit Link | Holt sie dort, wo sie wirklich liegen. Für die per E-Mail hat Haben einen eigenen [E-Mail-Import](https://haben.app/belege.html#belege-per-e-mail) |
| Von Hand | Jeden Monat einloggen, klicken, herunterladen, umbenennen, hochladen | Einmal einrichten |

## Schnellstart

Erst mal ansehen? Die [Live-Demo](https://speicherstadt.org/abgeholt/demo/) läuft ganz im Browser, mit ausgedachten
Konten und Rechnungen: abrufen, Code eingeben, Rechnungen ansehen, an Belegt und Haben weitergeben. Nichts wird gespeichert.

**Als App:** unter [Releases](https://github.com/Speicherstadt/abgeholt/releases/latest) die Datei für dein System
laden und einmal installieren. Abgeholt startet dann beim Anmelden und öffnet die Oberfläche als eigenes Fenster
oder als Tab im Browser (Einstellungen › Über Abgeholt › Öffnen als); sie liegt immer unter <http://localhost:4317>.

```sh
chmod +x abgeholt-linux-x64 && ./abgeholt-linux-x64 install   # macOS: abgeholt-darwin-arm64, Windows: abgeholt-windows-x64.exe install
```

Für die Portale braucht es ein installiertes Google Chrome, Microsoft Edge, Brave oder Chromium (nicht als Flatpak oder
Snap; fürs Fenster der Oberfläche geht auch ein Flatpak).

**Aus dem Quellcode**, mit [Bun](https://bun.sh/) 1.4:

```sh
git clone https://github.com/Speicherstadt/abgeholt && cd abgeholt
bun install
bunx playwright install chromium   # falls kein Chrome installiert ist
bun run build
bun run start                      # http://localhost:4317; bun run app baut die App als eine Datei
```

Dann unter **Konten › Konto anlegen** ein Rezept wählen, anmelden bzw. Token eintragen und **Abrufen**.

Abgeholt hört nur auf 127.0.0.1 und hat keine eigene Anmeldung. Die Daten liegen im Datenordner (als App
`~/.local/share/abgeholt` bzw. der Ordner deines Systems, aus dem Quellcode `data/`): Datenbank, Rechnungen, eigene
Rezepte und, verschlüsselt mit dem Schlüssel `secret.key`, Sitzungen, Tokens und Zugangsdaten. Alle Einstellungen
(Port, Datenordner, Browser …) stehen im [Schnellstart](https://speicherstadt.org/abgeholt/schnellstart.html#einstellungen).

## An Belegt und Haben weitergeben

**Belegt**, das Dokumentenarchiv der Speicherstadt: Unter **Weitergabe › Belegt anbinden** Adresse und Token
eintragen. In [Belegt](https://belegt.store/) legst du unter **Quellen › Schnittstelle** ein API-Token mit dem Recht
„schreiben“ an. Jede Rechnung kommt dort revisionssicher als Original an, mit Texterkennung und Aufbewahrungsfrist;
dieselbe Datei legt Belegt nur einmal an ([Doku](https://speicherstadt.org/abgeholt/weitergabe.html#an-belegt)).

**Haben**, die Buchhaltung: Unter **Weitergabe › Haben anbinden** Adresse und Token eintragen. In Haben legst du unter **Einstellungen ›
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

### Aus der App, ohne Repo

Mit der App aus dem Release baut dein eigener Agent das Rezept über MCP
([Doku](https://speicherstadt.org/abgeholt/rezepte-entwickeln.html#aus-der-app)):

1. **Einstellungen › KI und API:** Zugang einschalten, Token mit dem Recht „Rezepte entwickeln“ anlegen und den
   angezeigten Befehl `claude mcp add …` ausführen (oder deinen Agenten per MCP verbinden).
2. **Rezepte › Rezept erstellen:** Portal eintragen und den Auftrag an deinen Agenten geben. Er öffnet das Portal in
   einem Fenster; anmelden, Captchas und Bestätigungen machst du selbst. Dann schreibt und testet er das Rezept, bis
   eine Rechnung als PDF ankommt. Es steht danach im Katalog unter **Eigene** und holt ab wie jedes andere.
3. **Für alle einreichen** in den Details des Rezepts: prüft auf persönliche Daten und einen bestandenen Testlauf,
   meldet dich mit einem Code bei GitHub an und öffnet den Pull Request.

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

### Im Repo, mit einem Agenten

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
2. `listInvoices` liefert `{ id, date, total?, currency?, title?, data? }`, `download` das PDF oder XML. Jeder Schritt bekommt
   mit `ctx.step("…")` einen Namen, damit ein Fehler sagt, wo es bricht.
3. `bun run start`, Konto anlegen, abrufen, im Protokoll jeden Schritt ansehen. Dann `bun run check` und ein Pull
   Request.

**Regeln:** keine KI zur Laufzeit · Selektoren über Rolle und Text oder interne JSON-Endpunkte · keine
persönlichen Daten im Repo · nur lesen, nie bestellen oder kündigen · Captchas löst das Rezept nicht, dafür gibt
es das Login-Fenster.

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

Dann bricht der Abruf in einem benannten Schritt, etwa „amazon-de 1.0.0, Schritt ‚Bestellungen lesen‘“. Mit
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
<summary><b>Ist das sicher?</b></summary>

Der Code ist offen; ein unabhängiges Audit gibt es bisher nicht.

- **Abgesichert:** Sitzungen, Tokens, Zugangsdaten und Webhook-Header liegen nur verschlüsselt (AES-256-GCM) in deinem
  Datenordner, die API gibt sie nie heraus. Abgeholt hört nur auf 127.0.0.1 und lehnt Anfragen fremder Webseiten
  (anderer Host oder Origin) ab. Rezepte dürfen nur den Rezept-Vertrag und Typen aus playwright importieren; das
  prüfen CI und App.
- **Eigene Rezepte sind Code:** Sie laufen ohne Sandbox mit den Rechten von Abgeholt. Darum ist das Recht „Rezepte
  entwickeln“ für Tokens nie vorausgewählt, und Löschen geht nur in der Oberfläche.
- **Wenige Abhängigkeiten:** wenige Pakete zur Laufzeit, ohne Komponentenbibliothek; bekannte Lücken prüft `bun audit`
  in jeder CI.
- **Offen für alle:** Lücken bitte vertraulich melden, wie in [SECURITY.md](SECURITY.md) beschrieben.
</details>

<details>
<summary><b>Wird Abgeholt mit KI entwickelt?</b></summary>

Ja, mit Coding-Agenten, aber nicht ungeprüft: Jede Änderung bringt Tests mit, die Regeln am Pull Request prüft die
[Werkbank](https://github.com/Speicherstadt/werkbank), und gemergt wird von einem Menschen. Jedes Rezept ist am echten
Portal getestet. Zur Laufzeit gibt es keine KI.
</details>

<details>
<summary><b>Brauche ich Haben?</b></summary>

Nein. Abgeholt kennt keine andere App: Die Rechnungen liegen in deinem Datenordner und in der App, und der
Datei-Webhook liefert an jedes Ziel mit Upload-Schnittstelle. Mit Haben ist es nur besonders einfach.
</details>

## Dokumentation

Alles im Detail: **https://speicherstadt.org/abgeholt/**. Zum Einstieg [Schnellstart](https://speicherstadt.org/abgeholt/schnellstart.html)
und [Anmelden](https://speicherstadt.org/abgeholt/anmelden.html), zum Weitergeben [Weitergabe an Belegt und Haben](https://speicherstadt.org/abgeholt/weitergabe.html),
für eigene Rezepte [Rezepte entwickeln](https://speicherstadt.org/abgeholt/rezepte-entwickeln.html), dazu die
[REST-API](https://speicherstadt.org/abgeholt/api.html) und der [Plan](https://speicherstadt.org/abgeholt/plan.html).

## Entwicklung

[![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Bun](https://img.shields.io/badge/Bun-000000?logo=bun&logoColor=white)](https://bun.sh)
[![Hono](https://img.shields.io/badge/Hono-OpenAPI-e36002?logo=hono&logoColor=white)](https://hono.dev)
[![Solid](https://img.shields.io/badge/Solid-2-2c4f7c?logo=solid&logoColor=white)](https://www.solidjs.com)
[![Playwright](https://img.shields.io/badge/Playwright-2ead33?logo=playwright&logoColor=white)](https://playwright.dev)
[![SQLite](https://img.shields.io/badge/SQLite-Drizzle-003b57?logo=sqlite&logoColor=white)](https://orm.drizzle.team)

Voraussetzungen: Bun 1.4 und Git; Chromium bringt Playwright mit (`bunx playwright install chromium`).

```sh
bun install
bun run dev                # Server mit --watch und Vite auf http://localhost:5173
bun run check              # Typen, Biome, Modulgrenzen, Solid 2, Vitest, Build
bun run browser            # Entwickler-Browserprofil mit Debug-Port 9223 für den Agenten
```

| Teil | Inhalt |
|---|---|
| `src/recipe` | Rezept-Vertrag, Ausführung, Browser und Login-Fenster, TOTP, Codes aus Mails |
| `src/server` | Hono mit REST und OpenAPI (`api/`), Abläufe je Bereich (`service/`), SQLite mit Drizzle, Datei-Webhook, Postfach |
| `src/ui` | Oberfläche in Solid 2 mit eigenen Komponenten, auf Deutsch und Englisch (`messages/`) |
| `recipes` | ein Ordner je Portal |
| `.agents/skills` | `recipe-author`, `browser-profile`, `checks` und die gemeinsamen Skills der Werkbank |

Regeln für Agenten in [`AGENTS.md`](AGENTS.md), Gestaltung in [`DESIGN.md`](DESIGN.md), für Solid-Code die Referenz in
[`docs/solid-2.0/`](docs/solid-2.0/).

## Mitwirken

Fehler und Ideen gern als Issue, mit dem [Formular für Fehlerberichte](https://github.com/Speicherstadt/abgeholt/issues/new?template=fehler.yml)
oder für [Funktionswünsche und neue Portale](https://github.com/Speicherstadt/abgeholt/issues/new?template=funktionswunsch.yml).
Sicherheitslücken bitte privat melden, siehe [SECURITY.md](SECURITY.md). Am meisten hilft ein **neues Rezept** für ein
Portal, das du nutzt: Skill `recipe-author` oder [von Hand](#von-hand). Wie es weitergeht, steht in
[CONTRIBUTING.md](CONTRIBUTING.md) und unter [Mitwirken](https://speicherstadt.org/abgeholt/mitwirken.html).

---

<div align="center">

⭐ **Gefällt dir Abgeholt?** Ein [Stern auf GitHub](https://github.com/Speicherstadt/abgeholt) hilft anderen, es zu finden.

[Fehler melden](https://github.com/Speicherstadt/abgeholt/issues/new?template=fehler.yml) &nbsp;·&nbsp; [Idee vorschlagen](https://github.com/Speicherstadt/abgeholt/issues/new?template=funktionswunsch.yml) &nbsp;·&nbsp; [Demo ausprobieren](https://speicherstadt.org/abgeholt/demo/)

Weitere Open-Source-Apps für deinen eigenen Server, etwa die Buchhaltung [Haben](https://haben.app/): **[speicherstadt.org](https://speicherstadt.org)**

<sub>Lizenz: <a href="LICENSE">AGPL-3.0</a> · © Tristan Teufel und Mitwirkende · Spiegel: <a href="https://git.speicherstadt.org/speicherstadt/abgeholt">git.speicherstadt.org</a><br>
Wer eine veränderte Fassung von Abgeholt für andere übers Netz betreibt, muss ihnen den Quellcode anbieten (§ 13 AGPL).<br>
Für IT-Dienstleister und Hoster: <a href="https://speicherstadt.org/partner/">Partnerprogramm</a>.<br>
Die Nutzungsbedingungen der Portale gelten auch für automatisierte Abrufe deiner eigenen Rechnungen.<br>
Amazon, eBay, GitHub, Cloudflare, smartmobil.de, Google, Claude, Anthropic, AliExpress, Temu, Bambu Lab, Tesla, CHECK24, ddownload, Bitwarden und GetMyInvoices sind Marken ihrer Inhaber; Abgeholt steht mit diesen Unternehmen nicht in Verbindung.</sub>

</div>
