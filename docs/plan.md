---
description: Der Plan hinter Abgeholt – Rezepte, Skills, Browser und Anmeldung, Schnittstellen, Technologien und Phasen.
---

# Abgeholt – Plan

Holt Rechnungen aus Online-Portalen und gibt sie über offene Schnittstellen weiter. Läuft beim
Nutzer, headless im Hintergrund. Integrationen kommen aus der Community.

## Ablauf

1. Entwickeln: Agent mit Playwright MCP am Entwickler-Browserprofil (Remote-Debugging) spielt den
   Klickpfad einmal durch und schreibt ein Rezept.
2. Nutzen: Die App startet selbst einen Chromium und führt das Rezept headless aus, deterministisch,
   ohne LLM, und speichert die Rechnung.
3. Bricht ein Rezept, repariert der Agent es → Pull Request.

## Browser und Anmeldung

- **Abrufe laufen headless.** Abgeholt startet den Browser selbst (ein installiertes Chrome, Edge, Brave oder
  Chromium, sonst das Chromium von Playwright) und beendet ihn danach; der Nutzer startet nichts.
- **Sitzung pro Konto:** jedes Konto hat einen eigenen Browser-Kontext; Cookies und Local Storage
  (`storageState`) liegen verschlüsselt am Konto. So gehen auch mehrere Konten beim selben Portal.
- **Anmelden, in dieser Reihenfolge:**
  1. Sitzung gültig (`isLoggedIn`) → abrufen.
  2. Zugangsdaten am Konto hinterlegt und Rezept kann `login` → automatisch und unsichtbar anmelden;
     den TOTP-Code erzeugt Abgeholt aus dem hinterlegten Geheimnis.
  3. Sonst, oder bei Captcha, SMS-Code, Passkey → „Anmeldung nötig“. Der Knopf „Anmelden“ öffnet ein
     sichtbares Fenster mit der Login-Seite des Portals; der Nutzer meldet sich selbst an, Abgeholt
     speichert die Sitzung und schließt das Fenster.
- Standard ist das Login-Fenster (kein Passwort in der App); Zugangsdaten sind optional, für
  vollautomatische Abrufe. Einen Code per SMS/Mail während eines Abrufs fragt die UI in einem Dialog ab
  (`ctx.ask.code`).
- Blockt ein Portal headless, markiert sich das Rezept mit `headless: false`.
- Später auf einem Server: Abrufe headless; zum Anmelden die Sitzung vom eigenen Rechner übertragen
  oder das Login-Fenster aus der Ferne zeigen.

## Rezepte

Ein Ordner pro Portal, keine zentrale Liste:

```
recipes/amazon-de/
  recipe.ts
  README.md    Voraussetzungen (2FA …), zuletzt geprüft
```

| Art | Wann | Technik |
|---|---|---|
| API-Rezept | Portal hat eine API | `fetch`, Token als Geheimnis – immer bevorzugt |
| Browser-Rezept | keine API | Playwright, eigener Kontext je Konto, headless |

Vertrag:

```ts
listInvoices(ctx, { since })  // → [{ id, date, total?, title?, data }]
download(ctx, invoice)        // → PDF oder XML (XRechnung)
isLoggedIn(ctx)               // nur Browser-Rezepte
loginUrl                      // Browser-Rezepte: Login-Seite für das Fenster
login(ctx, zugang)            // optional: Benutzer, Passwort, ctx.totp()
// dazu: id, name, version, secrets?, hosts?, headless?
```

Regeln: kein LLM zur Laufzeit · Selektoren über Rolle/Text oder interne JSON-Endpunkte ·
benannte Schritte (Fehler sagt, wo) · keine persönlichen Daten im Repo · Zugangsdaten nur
verschlüsselt am Konto, der Agent sieht sie nicht.

## Skills

**`browser-profile`** (zum Entwickeln, nicht für Nutzer) – eigenes Profil für jeden Chromium-Browser (Brave, Chrome, Chromium, Edge;
nativ oder als Flatpak, etwa Brave unter `~/.var/app/com.brave.Browser/`) anlegen, Browser mit
`--remote-debugging-port` auf 127.0.0.1 starten, `@playwright/mcp` mit `--cdp-endpoint` in
`.mcp.json`.

**`recipe-author`**
- Neu: API vorhanden? → API-Rezept. Sonst Klickpfad per MCP erforschen, Rezept schreiben, in der App
  testen, PR.
- Reparieren: Fehlerbericht des Abrufs (Rezept, Version, Schritt) → Pfad nachspielen, Rezept
  korrigieren, Version erhöhen, testen, PR.

## Schnittstellen

Abgeholt kennt keine anderen Apps.

- **REST** `/api/v1` mit OpenAPI: Rezepte, Konten, Abrufe, Rechnungen (auch für die eigene UI)
- **Weitergabe per Datei-Webhook**, wie die Workflow-Aktion „Webhook“ von Paperless-ngx: bei jeder
  neuen Rechnung ein `multipart/form-data`-POST mit der Datei. URL, Header und Parameter sind frei
  einstellbar, mit Platzhaltern (`{{recipe}}`, `{{invoice_id}}`, `{{date}}`, `{{title}}`).
  Ein Ziel kann mehrfach angelegt werden; Fehlversuche werden wiederholt.

**Haben** braucht dafür keine Änderung. Es hat schon `POST /api/v1/belege` für Werkzeuge, „die
Rechnungen aus einem Postfach oder Kundenportal holen“ (docs/api.md in Speicherstadt/haben):

| Einstellung | Wert |
|---|---|
| URL | `https://<haben>/api/v1/belege` |
| Header | `Authorization: Bearer <Token mit belege:anlegen>` |
| Datei-Feld | `datei` |
| `externalSource` | `abgeholt` |
| `externalId` | `{{recipe}}:{{invoice_id}}` |
| `dateiname` | `{{recipe}} {{date}} {{invoice_id}}` |

Haben liest E-Rechnungen und (mit KI) PDFs aus und legt jede Datei und jede
`externalSource`/`externalId` nur einmal an. Erneutes Senden ist damit gefahrlos.
## Technologien

| Zweck | Wahl |
|---|---|
| Sprache, Runtime | TypeScript strict, Bun |
| Browser-Steuerung | `playwright` (`chromium.launch`, zum Entwickeln `connectOverCDP`), `@playwright/mcp` |
| UI | Solid 2, shadcn-Stil ohne Komponentenbibliothek wie in Soll: eigene Komponenten auf nativen Elementen (`<dialog>`, Popover-API), eigene `cn()` und `variants()`, Icons aus `lucide` über eine eigene `Icon`-Komponente (`lucide-solid` kennt nur Solid 1), Tailwind 4, Geist, Zinc – schlicht, Funktionen zuerst |
| Solid-Referenz | `docs/solid-2.0/` – RFCs, `MIGRATION.md`, `CHEATSHEET.md` aus `solidjs/solid` unverändert kopiert wie in Soll; Solid-Code stützt sich darauf, nicht aufs Gedächtnis (1.x); nicht Teil der Website |
| REST | Hono mit `@hono/zod-openapi` |
| Validierung | Zod |
| Datenbank | SQLite (`bun:sqlite`) mit Drizzle |
| Tests | Vitest für Ablauf und Weitergabe (die Anfrage an Haben geprüft gegen sein Upload-Schema); keine Fake-Portale: Rezepte werden am echten Portal im Browserprofil geprüft (Skill `recipe-author`) |
| Lint, Format | Biome, `tsc --noEmit` |
| Doku | Zensical wie in Haben (`mkdocs.yml`, `requirements-docs.txt`, `.github/workflows/docs.yml`) |
| CI, Release | Workflows aus `firsttris/workflows`; Tests im offiziellen Playwright-Image |
| App auf dem Rechner | eine Datei aus `bun build --compile` (`scripts/app.ts`), Oberfläche als eigenes Fenster im App-Modus eines installierten Chromium (auch Flatpak) oder als Tab; kein Desktop-Framework (siehe „Als App auf dem Rechner“) |
| KI-Assistenten | MCP-Server mit `@modelcontextprotocol/sdk` wie in Haben, API-Tokens auch für REST |

## Phasen

Von Anfang an eine App mit einfacher UI; wichtig sind die Funktionen, nicht die Optik.

| | |
|---|---|
| 1 | Beide Skills, Rezept-Vertrag; App (Hono-Server, REST, SQLite, schlichte Solid-UI): Rezepte ausführen, Rechnungen herunterladen und anzeigen; bereits abgeholte Rechnungen (Rezept + Rechnungs-ID) nicht erneut laden |
| 2 | Pilot-Rezepte: GitHub, Smartmobil, Amazon.de (Browser), ein API-Rezept (Kandidat: Cloudflare) |
| 3 | Datei-Webhook mit Wiederholung → Übergabe an Haben |
| 4 | Regelmäßiger Abruf, 2FA (TOTP), Rezept-CI (Schema, Lint, PII-Prüfung), Reparatur-PRs per Agent |
| 5 | UI ausbauen; MCP-Server und API-Tokens wie in Haben (erledigt) |
| 6 | App auf dem Rechner: eine Datei je System, `abgeholt install` mit Autostart, Fenster im App-Modus, Zeitplan, Desktop-Meldungen, Release-Workflow (erledigt) |
| 7 | Rezepte aus der App entwickeln: Katalog, eigene Rezepte im Datenordner, MCP-Werkzeuge `rezept_*` und `portal_*` mit dem Recht „entwickeln“ (erledigt); Einreichen als Pull Request aus der App mit Device Flow (erledigt) |
| später | eigener Download von Chromium, wenn kein Browser installiert ist; Heimserver mit Login wie in Haben und Live-Ansicht für die Portal-Anmeldung |

## Als App auf dem Rechner

**Entscheidung (Dezember 2026):** Abgeholt läuft beim Nutzer, nicht in der Cloud und vorerst nicht auf einem Server.
Anmelden und Abrufen gehören an denselben Ort: Portale binden Sitzungen an Browser und IP (Cloudflare lehnte bei
Claude eine übernommene Sitzung ab), Rechenzentrums-IPs bekommen mehr Captchas, Passkeys hängen am Gerät.
GetMyInvoices ist denselben Weg gegangen und bietet neben der Cloud eine Desktop-App, die lokal abruft und nur die
fertigen Rechnungen hochlädt. Bei uns gehen sie per Datei-Webhook an Haben, wo immer Haben läuft.

**Form:** kein Desktop-Framework, sondern eine ausführbare Datei je System (`bun run app`, im Release für Linux,
Windows, macOS). Sie enthält Server, Oberfläche, Rezepte und Migrationen.
- `abgeholt install` kopiert sie an einen festen Ort und richtet den Start beim Anmelden ein (systemd-Benutzerdienst,
  Run-Schlüssel, LaunchAgent) sowie einen Eintrag im Startmenü (`abgeholt oeffnen`: Oberfläche als Fenster im App-Modus von Chromium oder als Tab, einstellbar); `abgeholt uninstall` entfernt das, die Daten bleiben.
- Die Oberfläche öffnet sich als eigenes Fenster (`--app`, eigenes Profil im Datenordner) oder als Tab, einstellbar.
- Daten im Ordner des Systems (`~/.local/share/abgeholt`, `%LOCALAPPDATA%\Abgeholt`,
  `~/Library/Application Support/Abgeholt`).
- Portale öffnet ein installiertes Chrome, Edge, Brave oder Chromium (für die Portale ein ganz normaler Browser),
  sonst das Chromium von Playwright. Browser als Flatpak oder Snap lassen sich nicht fernsteuern; fürs
  Fenster der Oberfläche reicht auch ein Flatpak, nach dem Chromium von Playwright (ein Flatpak meldet sich unter
  Wayland mit seiner eigenen App-ID, die Taskleiste zeigt dann dessen Symbol).
- Zeitplan „Automatisch abrufen“ (täglich zur Uhrzeit, verpasste Abrufe beim Start nachgeholt) und Desktop-Meldungen
  mit Bordmitteln (`notify-send`, Toast über PowerShell, `osascript`), wenn ein Konto Anmeldung oder Code braucht.

**Verworfen:** Tauri (wie Schreibzeug) bringt eine Rust-Werkzeugkette und einen Sidecar für den Bun-Server;
Electrobun braucht seit Version 2 eine eigene, sehr junge Werkzeugkette (Hutch) und hängt an einem Entwickler;
Electron hieße den Server auf Node umbauen und eine große App. Ein iframe der Portale geht nicht (Einbetten
verboten, Cookies landeten im falschen Browser).

**Offen:** Wenn kein Browser installiert ist, lädt Abgeholt noch kein Chromium selbst (Playwrights Installer läuft
in der kompilierten Datei nicht); bis dahin nennt der Abruf, was zu installieren ist. Signieren der Dateien für
Windows und macOS (sonst warnt das System beim ersten Start).

## Bewusst nicht in Abgeholt

- **E-Mail-Import:** Haben holt Belege schon selbst per IMAP, mit Absender-Freigabe.
- **Auslesen der Rechnungsdaten, Duplikate, Archiv:** macht Haben.
