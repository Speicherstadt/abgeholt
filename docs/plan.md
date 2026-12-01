# Abgeholt – Plan

Holt Rechnungen aus Online-Portalen und gibt sie über offene Schnittstellen weiter. Läuft beim
Nutzer, mit seinem Browserprofil. Integrationen kommen aus der Community.

## Ablauf

1. Eigenes Browserprofil (Brave/Chrome) mit Remote-Debugging; der Nutzer loggt sich selbst ein.
2. Agent mit Playwright MCP spielt den Klickpfad einmal durch und schreibt ein Rezept.
3. Die App führt das Rezept deterministisch aus, ohne LLM, und speichert die Rechnung.
4. Bricht ein Rezept, repariert der Agent es → Pull Request.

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
| Browser-Rezept | keine API | Playwright über CDP am Nutzerprofil |

Vertrag:

```ts
listInvoices(ctx, { since })  // → [{ id, date, total?, title?, data }]
download(ctx, invoice)        // → PDF oder XML (XRechnung)
isLoggedIn(ctx)               // nur Browser-Rezepte
// dazu: id, name, version
```

Regeln: kein LLM zur Laufzeit · Selektoren über Rolle/Text oder interne JSON-Endpunkte ·
benannte Schritte (Fehler sagt, wo) · keine persönlichen Daten im Repo · Agent tippt keine
Passwörter.

## Skills

**`browser-profile`** – eigenes Profil für jeden Chromium-Browser (Brave, Chrome, Chromium, Edge;
nativ oder als Flatpak, etwa Brave unter `~/.var/app/com.brave.Browser/`) anlegen, Browser mit
`--remote-debugging-port` auf 127.0.0.1 starten, `@playwright/mcp` mit `--cdp-endpoint` in
`.mcp.json`. Vorbild ist das Brave-Agent-Profil auf Tristans PC; die ersten Rezepte entstehen damit.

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
| Browser-Steuerung | `playwright` (`chromium.connectOverCDP`), `@playwright/mcp` |
| UI | Solid 2, shadcn-Stil ohne Komponentenbibliothek wie in Soll: eigene Komponenten auf nativen Elementen (`<dialog>`, Popover-API), eigene `cn()` und `variants()`, Icons aus `lucide` über eine eigene `Icon`-Komponente (`lucide-solid` kennt nur Solid 1), Tailwind 4, Geist, Zinc – schlicht, Funktionen zuerst |
| Solid-Referenz | `docs/solid-2.0/` – RFCs, `MIGRATION.md`, `CHEATSHEET.md` aus `solidjs/solid` unverändert kopiert wie in Soll; Solid-Code stützt sich darauf, nicht aufs Gedächtnis (1.x); nicht Teil der Website |
| REST | Hono mit `@hono/zod-openapi` |
| Validierung | Zod |
| Datenbank | SQLite (`bun:sqlite`) mit Drizzle |
| Tests | Vitest für Ablauf und Weitergabe (die Anfrage an Haben geprüft gegen sein Upload-Schema); keine Fake-Portale: Rezepte werden am echten Portal im Browserprofil geprüft (Skill `recipe-author`) |
| Lint, Format | Biome, `tsc --noEmit` |
| Doku | Zensical wie in Haben (`mkdocs.yml`, `requirements-docs.txt`, `.github/workflows/docs.yml`) |
| CI, Release | Workflows aus `firsttris/workflows` |

## Phasen

Von Anfang an eine App mit einfacher UI; wichtig sind die Funktionen, nicht die Optik.

| | |
|---|---|
| 1 | Beide Skills, Rezept-Vertrag; App (Hono-Server, REST, SQLite, schlichte Solid-UI): Rezepte ausführen, Rechnungen herunterladen und anzeigen; bereits abgeholte Rechnungen (Rezept + Rechnungs-ID) nicht erneut laden |
| 2 | Pilot-Rezepte: GitHub, Smartmobil, Amazon.de (Browser), ein API-Rezept (Kandidat: Cloudflare) |
| 3 | Datei-Webhook mit Wiederholung → Übergabe an Haben |
| 4 | Regelmäßiger Abruf, 2FA (TOTP), Rezept-CI (Schema, Lint, PII-Prüfung), Reparatur-PRs per Agent |
| 5 | UI ausbauen |
| später | eigener MCP-Server, falls Agenten Abgeholt direkt nutzen sollen |

## Bewusst nicht in Abgeholt

- **E-Mail-Import:** Haben holt Belege schon selbst per IMAP, mit Absender-Freigabe.
- **Auslesen der Rechnungsdaten, Duplikate, Archiv:** macht Haben.

## Offen

- Nutzungsbedingungen der Portale in der README erwähnen
