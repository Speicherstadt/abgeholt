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

**`browser-profile`** – eigenes Profil anlegen (Brave-Flatpak: unter
`~/.var/app/com.brave.Browser/`), Browser mit `--remote-debugging-port` auf 127.0.0.1 starten,
`@playwright/mcp` mit `--cdp-endpoint` in `.mcp.json`.

**`recipe-author`**
- Neu: API vorhanden? → API-Rezept. Sonst Klickpfad per MCP erforschen, Rezept schreiben, in der App
  testen, PR.
- Reparieren: Fehlerbericht des Abrufs (Rezept, Version, Schritt) → Pfad nachspielen, Rezept
  korrigieren, Version erhöhen, testen, PR.

## Schnittstellen

Abgeholt kennt keine anderen Apps. Abnehmer (Haben, n8n, DATEV-Tools) hängen sich an:

- **REST** `/api/v1` mit OpenAPI
- **Webhooks** (Standard Webhooks, signiert): `document.created` mit Metadaten und Download-Link
- **Feed** `GET /api/v1/documents?after=<cursor>`

Haben: Webhook-Adresse in Abgeholt eintragen oder Feed abfragen. Abgeholt liefert Datei und die Metadaten des Rezepts; das Auslesen der Rechnungsdaten macht Haben.

## Technologien

| Zweck | Wahl |
|---|---|
| Sprache, Runtime | TypeScript strict, Bun |
| Browser-Steuerung | `playwright` (`chromium.connectOverCDP`), `@playwright/mcp` |
| UI | Solid 2, shadcn-Stil (Kobalte), Tailwind 4 – schlicht, Funktionen zuerst |
| REST | Hono mit `@hono/zod-openapi` |
| Webhooks | `standardwebhooks` |
| Validierung | Zod |
| Datenbank | SQLite (`bun:sqlite`) mit Drizzle |
| Tests | Vitest, Playwright E2E gegen ein Fake-Portal |
| Lint, Format | Biome, `tsc --noEmit` |
| Doku | MkDocs Material |
| CI, Release | Workflows aus `firsttris/workflows` |

## Phasen

Von Anfang an eine App mit einfacher UI; wichtig sind die Funktionen, nicht die Optik.

| | |
|---|---|
| 1 | Beide Skills, Rezept-Vertrag; App (Hono-Server, REST, SQLite, schlichte Solid-UI): Rezepte ausführen, Rechnungen herunterladen und anzeigen; Duplikate erkennen (Rezept + Rechnungs-ID, SHA-256 der Datei) |
| 2 | Pilot-Rezepte: GitHub, Smartmobil, Amazon.de (Browser), ein API-Rezept (Kandidat: Cloudflare) |
| 3 | Webhooks und Feed → Übergabe an Haben |
| 4 | E-Mail-Import (Gmail-API, IMAP): Vorfilter (PDF/XML-Anhang, E-Rechnung, Stichwörter), Absender-Regeln, LLM nur für unklare Fälle |
| 5 | Regelmäßiger Abruf, 2FA (TOTP), Rezept-CI (Schema, Lint, PII-Prüfung), Reparatur-PRs per Agent |
| 6 | UI ausbauen |
| später | eigener MCP-Server, falls Agenten Abgeholt direkt nutzen sollen |

## Offen

- Eingang für Webhooks/Feed in Haben; Haben liest die Rechnungsdaten aus und erkennt Duplikate über Quellen hinweg (Portal und E-Mail: andere Datei, gleiche Rechnungsnummer)
- Nutzungsbedingungen der Portale in der README erwähnen
