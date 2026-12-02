---
description: Rechnungen per Datei-Webhook weitergeben – an das Dokumentenarchiv Belegt, die Buchhaltung Haben oder jede App mit Upload, mit Platzhaltern und Wiederholung.
---

# Weitergabe an Belegt und Haben

Bei jeder neuen Rechnung schickt Abgeholt die Datei an jedes eingeschaltete Ziel: ein `multipart/form-data`-POST.
Für die beiden Apps der Speicherstadt gibt es fertige Vorlagen, [Belegt](#an-belegt) als Dokumentenarchiv und
[Haben](#an-haben) als Buchhaltung; jede andere App mit Upload-Schnittstelle, etwa Paperless-ngx, lässt sich über
**Anderes Ziel** genauso beliefern.

![Weitergabe in Abgeholt: Ziel Haben und die Zustellungen mit Stand und letzter Antwort](assets/screenshots/weitergabe-hell.png#only-light)
![Weitergabe in Abgeholt, dunkles Design](assets/screenshots/weitergabe-dunkel.png#only-dark)

## Ein Ziel anlegen

Unter **Weitergabe › Anderes Ziel**:

| Feld | Bedeutung |
|---|---|
| URL | Wohin der POST geht; Platzhalter erlaubt (werden URL-kodiert) |
| Header | Eine Zeile je Header, `Name: Wert`, etwa das Token. Verschlüsselt gespeichert |
| Datei-Feld | Name des Formularfelds mit der Datei, etwa `datei` oder `file` |
| Parameter | Weitere Formularfelder, eine Zeile je Feld, `name=wert` |

**Vorhandene senden** schickt alle schon abgeholten Rechnungen an ein neues Ziel.

## Platzhalter

| Platzhalter | Wert |
|---|---|
| `{{recipe}}` | Rezept-ID, z. B. `amazon-de` |
| `{{recipe_name}}` | Name des Rezepts, z. B. `Amazon.de` |
| `{{account}}` | Name des Kontos |
| `{{invoice_id}}` | Kennung der Rechnung im Portal |
| `{{date}}` | Rechnungsdatum, `JJJJ-MM-TT` |
| `{{title}}` | Titel der Rechnung (leer, wenn das Portal keinen nennt) |
| `{{filename}}` | Dateiname mit Endung |

Unbekannte Platzhalter lehnt Abgeholt beim Speichern ab.

## Wiederholung

| Antwort des Ziels | Folge |
|---|---|
| 2xx | zugestellt |
| 409 | zugestellt: Das Ziel hat die Datei schon (Belegt und Haben melden so dieselbe Datei) |
| 5xx, 408, 425, 429, keine Verbindung | neuer Versuch nach 1 min, 5 min, 30 min, 2 h, 6 h, 24 h; danach gescheitert |
| andere 4xx (etwa 401: Token abgelaufen) | gescheitert, ohne weiteren Versuch |

Unter **Zustellungen** steht jede Zustellung mit der letzten Antwort; **Jetzt senden** versucht eine wartende
oder gescheiterte sofort erneut.

## An Belegt

**Weitergabe › Belegt anbinden** füllt alles vor; du trägst nur Adresse und Token ein. [Belegt](https://belegt.store/)
ist das Dokumentenarchiv der Speicherstadt: revisionssicher mit Aufbewahrungsfrist nach GoBD, Texterkennung, Suche
und Prüferzugang. In Belegt legst du dafür unter **Quellen › Schnittstelle** ein API-Token mit dem Recht
„schreiben“ an.

| Einstellung | Wert |
| --- | --- |
| URL | `https://<belegt>/api/dokumente` |
| Header | `Authorization: Bearer <Token>` |
| Datei-Feld | `datei` |

Die Rechnungen kommen in Belegt im Eingang an, als Original und unveränderbar; Workflows ordnen sie nach Tags,
Dokumenttyp und Korrespondent ein. Dieselbe Datei legt Belegt nur einmal an und antwortet mit `409`, das gilt hier
als zugestellt; erneutes Senden ist gefahrlos (siehe [REST-API von Belegt](https://belegt.store/api.html)).

## An Haben

**Weitergabe › Haben anbinden** füllt alles vor; du trägst nur Adresse und Token ein. In Haben legst du dafür
unter **Einstellungen › KI-Assistenten und API** ein Token nur mit dem Recht „Belege anlegen“
(`belege:anlegen`) an.

| Einstellung | Wert |
| --- | --- |
| URL | `https://<haben>/api/v1/belege` |
| Header | `Authorization: Bearer <Token>` |
| Datei-Feld | `datei` |
| `externalSource` | `abgeholt` |
| `externalId` | `{{recipe}}:{{invoice_id}}` |
| `dateiname` | `{{recipe}} {{date}} {{invoice_id}}` |

Die Rechnungen landen in Haben unter **Belege** als „Zu prüfen“; E-Rechnungen liest Haben direkt, PDFs auf Wunsch
per KI. Haben legt jede Datei und jede Referenz nur einmal an – erneutes Senden ist gefahrlos. Haben nimmt nur
diese Felder an; ein zusätzlicher Parameter führt zu `400` (siehe [REST-API von Haben](https://haben.app/api.html#belege)).
