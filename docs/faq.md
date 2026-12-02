---
description: Häufige Fragen zu Abgeholt – Kosten, Passwörter, umgebaute Portale, Betrieb auf einem Server, Nutzungsbedingungen, Sicherheit, KI in der Entwicklung und ob man Haben braucht.
---

# FAQ

## Was kostet Abgeholt?

Nichts (AGPL-3.0). Es läuft auf deinem Rechner oder Server; Kosten für KI fallen nur beim Schreiben von Rezepten
an, nicht beim Abrufen.

## Muss ich Abgeholt mein Passwort geben?

Nein. Standard ist das [Login-Fenster](anmelden.md): Du meldest dich auf der echten Seite des Portals an,
Abgeholt speichert nur die Sitzung. Erst wenn es sich nach Ablauf der Sitzung selbst neu anmelden soll,
hinterlegst du Zugangsdaten und das TOTP-Geheimnis – verschlüsselt, und die API gibt sie nie wieder heraus.

## Was passiert, wenn ein Portal seine Seite umbaut?

Dann bricht der Abruf in einem benannten Schritt, etwa „amazon-de 1.0.0, Schritt ‚Bestellungen lesen‘“. Mit
diesem Fehlerbericht repariert ein Agent das Rezept ([Rezepte entwickeln](rezepte-entwickeln.md)). API-Rezepte
brechen deutlich seltener; deshalb sind sie erste Wahl.

## Läuft das auch auf einem Server ohne Bildschirm?

Die Abrufe ja, sie laufen headless. Nur das Login-Fenster braucht einen Bildschirm: Melde dich auf deinem Rechner
an und übertrag die Sitzung (`PUT /api/v1/accounts/{id}/session`), oder hinterleg Zugangsdaten für den
automatischen Login.

## Ist das erlaubt?

Du holst deine eigenen Rechnungen aus deinen eigenen Konten, so wie du es von Hand tun würdest. Die
Nutzungsbedingungen der Portale gelten trotzdem; manche schließen automatisierte Zugriffe aus. Lies sie für die
Portale, die du nutzt.

## Ist das sicher?

Der Code ist offen; ein unabhängiges Audit gibt es bisher nicht.

- **Abgesichert:** Sitzungen, Tokens, Zugangsdaten und Webhook-Header liegen nur verschlüsselt (AES-256-GCM) in
  deinem Datenordner, die API gibt sie nie heraus. Abgeholt hört nur auf 127.0.0.1 und lehnt Anfragen fremder
  Webseiten (anderer Host oder Origin) ab.
- **Eigene Rezepte sind Code:** Sie laufen ohne Sandbox mit den Rechten von Abgeholt. Darum ist das Recht „Rezepte
  entwickeln“ für Tokens nie vorausgewählt, und Löschen geht nur in der Oberfläche
  ([KI-Assistenten](ki-assistenten.md#sicherheit)).
- **Lücken** bitte vertraulich melden, wie in
  [SECURITY.md](https://github.com/Speicherstadt/abgeholt/blob/main/SECURITY.md) beschrieben.

## Wird Abgeholt mit KI entwickelt?

Ja, mit Coding-Agenten, aber nicht ungeprüft: Jede Änderung bringt Tests mit, die Regeln am Pull Request prüft die
[Werkbank](https://github.com/Speicherstadt/werkbank), und gemergt wird von einem Menschen. Jedes Rezept ist am
echten Portal getestet. Zur Laufzeit gibt es keine KI.

## Brauche ich Haben?

Nein. Die Rechnungen liegen in deinem Datenordner und in der App, und der [Datei-Webhook](weitergabe.md) liefert an
jedes Ziel mit Upload-Schnittstelle. Mit [Haben](https://haben.app/) ist es nur besonders einfach.

## Und GetMyInvoices?

Solche Dienste holen Rechnungen als Cloud-Dienst im Abo; deine Portal-Zugänge liegen dafür beim Anbieter.
Abgeholt macht dasselbe bei dir, kostenlos, und die Rezepte sind offen: Du siehst genau, was ein Rezept tut.
