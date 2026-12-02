---
description: Die REST-API von Abgeholt unter /api/v1 – Rezepte (auch eigene), Konten, Anmelden, Abrufe, Rechnungen, Webhooks, Zustellungen, Einstellungen und API-Tokens, mit OpenAPI-Beschreibung.
---

# REST-API

Alles, was die Oberfläche kann, geht über die REST-API unter `http://localhost:4317/api/v1`. Die vollständige
Beschreibung liefert Abgeholt als OpenAPI 3.1 unter `/api/v1/openapi.json`.

- **Lokal ohne Anmeldung:** Abgeholt hört auf 127.0.0.1 und lehnt Anfragen mit fremdem `Host` oder `Origin`
  ab, damit keine Webseite im Browser die API aufrufen kann.
- **Mit API-Token:** Programme und KI-Assistenten melden sich mit `Authorization: Bearer <Token>` an, auch von
  einem anderen Rechner; was ein Token darf, steht unter [KI-Assistenten und API-Tokens](ki-assistenten.md).
- **Geheimnisse gibt die API nie heraus:** Tokens, Zugangsdaten und Webhook-Header nur als Namen
  (`secretNames`, `headerNames`).
- **Mit Token** gelten nur die Rechte des Tokens ([REST mit Token](ki-assistenten.md#rest-mit-token)); `/settings/*`
  und alles, was Konten, Ziele oder Rezepte ändert, nur ohne Token aus der Oberfläche.
- **Fehler** haben immer die Form `{ "error": { "code": "…", "message": "…" } }`, mit deutscher Meldung.

| Endpunkt | |
|---|---|
| `GET /recipes` | Rezepte auflisten (mit Ladefehlern), mit Herkunft eingebaut oder eigen |
| `GET /recipes/{id}/source` | Quelltext (`recipe.ts`) und README eines Rezepts |
| `DELETE /recipes/{id}` | Eigenes Rezept löschen; ein überdecktes eingebautes gilt dann wieder |
| `POST /recipes/{id}/test` | Testlauf: listen und bis zu zwei zur Probe laden, nichts speichern |
| `GET /recipes/{id}/submission` | Einreichen als Pull Request: README, Testlauf, Funde persönlicher Daten, Stand |
| `POST /recipes/{id}/submission` | Einreichen starten (`fundeGeprueft`); antwortet mit dem Code für github.com/login/device |
| `GET /accounts` | Konten auflisten |
| `POST /accounts` | Konto anlegen |
| `GET /accounts/{id}` | Konto lesen |
| `PATCH /accounts/{id}` | Konto ändern (leere Geheimnisse bleiben unverändert) |
| `DELETE /accounts/{id}` | Konto löschen (abgeholte Rechnungen bleiben) |
| `POST /accounts/{id}/login` | Login-Fenster öffnen; der Nutzer meldet sich dort selbst an |
| `PUT /accounts/{id}/session` | Sitzung übernehmen (Playwright `storageState`: `cookies`, `origins`) |
| `DELETE /accounts/{id}/session` | Gespeicherte Sitzung vergessen |
| `POST /accounts/{id}/runs` | Abruf starten, optional `{ "since": "JJJJ-MM-TT" }`; läuft im Hintergrund |
| `POST /runs/all` | Alle Konten nacheinander abrufen |
| `GET /overview` | Was Handeln braucht: Konten mit Anmeldung, Code oder Fehler, gescheiterte Zustellungen |
| `GET /runs` | Abrufe auflisten, neueste zuerst |
| `GET /runs/{id}` | Abruf lesen, mit Fehlerbericht (Rezept, Version, Schritt) |
| `POST /runs/{id}/answer` | Offene Frage eines Abrufs beantworten (Code per SMS oder E-Mail) |
| `GET /invoices` | Rechnungen auflisten, neueste zuerst |
| `GET /invoices/{id}` | Rechnung lesen, mit dem Stand ihrer Zustellungen |
| `GET /invoices/{id}/file` | Datei der Rechnung (PDF oder XML); `?download=1` als Anhang |
| `GET /webhooks` | Webhook-Ziele auflisten, mit Platzhaltern |
| `POST /webhooks` | Webhook-Ziel anlegen |
| `PATCH /webhooks/{id}` | Webhook-Ziel ändern (leere Header-Werte bleiben unverändert) |
| `DELETE /webhooks/{id}` | Webhook-Ziel löschen |
| `POST /webhooks/{id}/send-existing` | Alle schon abgeholten Rechnungen an dieses Ziel schicken |
| `GET /deliveries` | Zustellungen auflisten |
| `POST /deliveries/{id}/retry` | Zustellung sofort erneut versuchen |
| `GET /settings/access` | Zugang für MCP und REST: Schalter, Tokens (ohne Klartext), letzte Aufrufe |
| `PUT /settings/access` | Zugang ein- oder ausschalten |
| `POST /settings/access/tokens` | Token mit Rechten anlegen; der Klartext steht nur in dieser Antwort |
| `DELETE /settings/access/tokens/{id}` | Token widerrufen |
| `GET /settings/mail` | Postfach für Einmalcodes (ohne Passwort) und Vorlagen bekannter Anbieter |
| `PUT /settings/mail` | Postfach speichern (leeres Passwort behält das gespeicherte) |
| `DELETE /settings/mail` | Postfach entfernen |
| `POST /settings/mail/test` | Am Postfach anmelden und den Ordner öffnen |
| `GET /settings/schedule` | Automatisch abrufen: an oder aus, Uhrzeit, letzter Lauf |
| `PUT /settings/schedule` | Automatisch abrufen einstellen |
| `GET /settings/window` | Öffnen als Fenster oder Tab (`oeffnen`), gefundener Browser, ob Abgeholt als App läuft |
| `PUT /settings/window` | Öffnen als Fenster (`app`) oder Tab (`browser`) einstellen |

Beispiel: alle Rechnungen eines Kontos seit Anfang 2024 abholen und den Stand abfragen.

```sh
curl -s -X POST localhost:4317/api/v1/accounts/<id>/runs \
  -H 'Content-Type: application/json' -d '{"since":"2024-01-01"}'
curl -s localhost:4317/api/v1/runs/<run-id>
```
