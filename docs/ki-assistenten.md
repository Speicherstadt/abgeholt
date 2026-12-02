---
description: Abgeholt mit Claude Code, Claude Desktop und anderen KI-Assistenten über MCP steuern – „Hol alle neuen Rechnungen“ – und mit API-Tokens aus eigenen Programmen über die REST-API.
---

# KI-Assistenten und API-Tokens

Abgeholt hat einen MCP-Server, wie [Haben](https://haben.app/). Ein KI-Assistent wie Claude Code fragt damit nach
deinen Rechnungen oder startet Abrufe: „Hol alle neuen Rechnungen“, „Was hat Google dieses Jahr abgebucht?“,
„Warum ist der Abruf bei Amazon gescheitert?“.

## Einrichten

1. In Abgeholt unter **Einstellungen › KI-Assistenten und API** den Zugang einschalten.
2. **Token anlegen**, einen Namen geben (etwa „Claude Code“) und die Rechte wählen:
    - **Lesen:** Konten, Rechnungen und Zustellungen ansehen, Rechnungen herunterladen.
    - **Abrufen:** Abrufe starten, einen genannten Code eingeben, Zustellungen erneut senden.
    - **Rezepte entwickeln:** eigene Rezepte schreiben und testen, Portale im Fenster öffnen (siehe
      [Rezepte entwickeln](rezepte-entwickeln.md#aus-der-app)). Nie vorausgewählt: Ein Rezept ist Code, der mit den
      Rechten von Abgeholt läuft. Gib dieses Recht nur deinem eigenen Agenten.
3. Das Token erscheint **nur einmal**. Der Dialog zeigt dazu den Befehl für Claude Code:

```sh
claude mcp add --transport http abgeholt http://localhost:4317/api/mcp --header "Authorization: Bearer abg_…"
```

Andere Clients verbinden sich per Streamable HTTP mit `http://localhost:4317/api/mcp` und schicken den Header
`Authorization: Bearer <Token>`.

## Werkzeuge

| Werkzeug | Recht | Was es tut |
|---|---|---|
| `uebersicht` | Lesen | Konten mit letztem Abruf und was Handeln braucht, Rechnungen gesamt und die neuesten, gescheiterte Zustellungen |
| `konten` | Lesen | Alle Konten mit Anmeldung und letztem Abruf, Fehler mit dem Schritt des Rezepts |
| `rechnungen` | Lesen | Rechnungen mit Filter nach Konto, Zeitraum und Suchtext, Summe in Euro, Link auf die Datei |
| `zustellungen` | Lesen | Weitergabe an die Ziele, Gescheiterte und Wartende zuerst |
| `abrufen` | Abrufen | Alle Konten oder ein Konto abrufen, im Hintergrund |
| `code_eingeben` | Abrufen | Code für einen wartenden Abruf eingeben, nur einen, den du gerade genannt hast |
| `erneut_senden` | Abrufen | Eine Zustellung sofort erneut senden |
| `rezept_anleitung` | Entwickeln | Ablauf, Regeln und Vertrag (`contract.ts`) für ein Rezept, dazu die vorhandenen Rezepte |
| `rezept_lesen` | Entwickeln | Quelltext und README eines eigenen oder eingebauten Rezepts |
| `rezept_speichern` | Entwickeln | Eigenes Rezept im Datenordner speichern und sofort laden |
| `rezept_testen` | Entwickeln | Testlauf: Rechnungen auflisten, bis zu zwei zur Probe laden, nichts speichern |
| `portal_oeffnen` | Entwickeln | Portal in einem sichtbaren Fenster öffnen; anmelden tust du dich selbst |
| `portal_seite`, `portal_netzwerk`, `portal_antwort` | Entwickeln | Seite, Anfragen und Antworten im Fenster lesen |
| `portal_schliessen` | Entwickeln | Sitzung sichern, Fenster schließen |

Anmelden im Portal, Captchas und Passkeys bleiben bei dir: Dafür verweist der Assistent auf Abgeholt.

## REST mit Token

Dieselben Tokens gelten für die [REST-API](api.md), auch von einem anderen Rechner, wenn Abgeholt dort erreichbar
ist (`ABGEHOLT_HOST`): `Authorization: Bearer <Token>`. Mit **Lesen** jede `GET`-Anfrage außer den Einstellungen, mit
**Abrufen** `POST /accounts/{id}/runs`, `POST /runs/all`, `POST /runs/{id}/answer` und
`POST /deliveries/{id}/retry`. Konten, Ziele und den Zugang selbst ändert ein Token nie; Rezepte entwickeln gibt es nur über MCP.

## Sicherheit

- **Aus ist aus:** Solange der Zugang ausgeschaltet ist, gilt kein Token.
- **Nur der Fingerabdruck:** Abgeholt speichert ein Token nur als SHA-256, verschlüsselt im Datenordner.
- **Widerrufen** wirkt sofort.
- **Protokoll:** Die letzten 50 Aufrufe stehen unter Einstellungen, mit Token, Werkzeug bzw. Pfad und Ergebnis.
- **Grenze:** höchstens 120 MCP-Nachrichten je Token und Minute.
- **Rezepte entwickeln heißt Code ausführen:** Ein eigenes Rezept läuft mit den Rechten von Abgeholt, eine Sandbox
  gibt es nicht. Darum ist das Recht nie vorausgewählt, und jedes eigene Rezept steht im Katalog unter „Eigene“ mit
  Quelltext und Löschen. Löschen und Einreichen als Pull Request gehen nur in der Oberfläche, nie mit einem Token.
