# Sicherheit

## Unterstützte Versionen

Abgeholt ist in der Beta; Sicherheitsfixes gibt es auf `main` und im jeweils neuesten Release. Bitte vor einer
Meldung auf den neuesten Stand aktualisieren.

## Eine Lücke melden

Der Weg hängt davon ab, wie schwer die Lücke ist. Bitte nie als öffentliches Issue.

- **Schwere Lücken bitte privat melden:**
  [Security › Report a vulnerability](https://github.com/Speicherstadt/abgeholt/security/advisories/new).
  Schwer heißt: die Lücke ist ohne Zugang zum Rechner ausnutzbar (etwa über eine fremde Webseite
  oder eine Rechnungsdatei), öffnet, ändert oder löscht fremde Daten, öffnet Geheimnisse oder Rechte, die man nicht hat,
  führt fremden Code aus oder leitet Geld um.
  Am meisten hilft ein fertiger Fix mit Test, etwa als Patch in der Meldung.
- **Alles andere bitte gleich beheben:** als gewöhnlicher Pull Request mit Test und Fix. Titel und Beschreibung sagen,
  was jetzt gilt, nicht wie der Angriff geht.
- **Unsicher, oder du kannst es nicht selbst beheben?** Dann privat melden, wir klären den Weg.

Eine gute private Meldung nennt die Version oder den Commit, den betroffenen Teil (Server, Oberfläche, Rezept,
Datei-Webhook), wie sich das Problem nachstellen lässt und was ein Angreifer damit erreicht. Keine echten Rechnungen,
Sitzungen oder Zugangsdaten mitschicken. Wir bestätigen die Meldung und veröffentlichen das Security Advisory mit dem
Release, das die Lücke behebt.

Besonders wichtig sind:

- Wege, an gespeicherte Sitzungen, Tokens, Zugangsdaten, Webhook-Header oder das Postfach-Passwort zu kommen, ohne
  den Schlüssel in `data/secret.key` (über die API, die Oberfläche, Protokolle oder Fehlermeldungen); den Benutzernamen
  gespeicherter Zugangsdaten zeigt die Oberfläche bewusst, mit einem API-Token kommt er nie zurück;
- Aufrufe der API von einer fremden Webseite im Browser (Host- und Origin-Prüfung umgehen, DNS-Rebinding, CSRF);
- Wege, mit einem API-Token mehr zu tun als seine Rechte erlauben, oder ohne gültiges Token an MCP oder REST zu kommen;
- Rezepte, die mehr tun können als der Vertrag erlaubt, etwa Dateien lesen oder Daten anderer Konten erreichen;
- Rechnungsdateien oder Webhook-Ziele, über die sich Code im Browser ausführen oder auf fremde Pfade schreiben lässt.

## Wie Abgeholt sich schützt

- Geheimnisse nur verschlüsselt (AES-256-GCM) in der Datenbank; der Schlüssel liegt mit Rechten nur für den Nutzer in
  `data/secret.key`. Wer den ganzen Datenordner hat, kann entschlüsseln: `data/` gehört geschützt gesichert.
- Der Server hört nur auf 127.0.0.1 und hat keine eigene Anmeldung; er nimmt nur Anfragen an `localhost` und von der
  eigenen Seite an.
- API-Tokens für MCP und REST gelten nur bei eingeschaltetem Zugang, nur mit ihren Rechten und nie für Einstellungen,
  Konten oder Ziele; gespeichert ist nur ihr SHA-256.
- Rezepte importieren nur den Vertrag (`scripts/modulgrenzen.ts` in der CI); alles andere gibt die App über `ctx`.
- XML-Rechnungen zeigt die Vorschau in einer Sandbox ohne Skripte.
- Bekannte Lücken in Abhängigkeiten prüft `bun audit` in jeder CI.
