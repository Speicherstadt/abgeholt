---
description: Abgeholt holt deine Rechnungen aus Online-Portalen wie Amazon, eBay, GitHub oder Cloudflare und gibt sie an Haben oder andere Apps weiter. Open Source, selbst gehostet, ohne Abo.
---

# Deine Rechnungen? Abgeholt.

**Schluss mit dem Portal-Marathon am Monatsende.**

Abgeholt holt deine Rechnungen aus Online-Portalen, von Amazon bis zum Mobilfunkanbieter, und reicht sie weiter,
etwa an [Haben](https://haben.app/). Open Source, auf deinem eigenen Rechner, ohne Abo und ohne dass deine
Zugangsdaten bei einem fremden Dienst liegen.

![Abgeholt: Rechnungen von Amazon, Cloudflare, GitHub, eBay und smartmobil mit Datum, Betrag und Stand der Weitergabe an Haben](assets/screenshots/rechnungen-hell.png#only-light)
![Abgeholt: Rechnungen von Amazon, Cloudflare, GitHub, eBay und smartmobil, dunkles Design](assets/screenshots/rechnungen-dunkel.png#only-dark)

[Schnellstart](schnellstart.md){ .md-button .md-button--primary } [Live-Demo](https://speicherstadt.org/abgeholt/demo/){ .md-button } [Rezepte](rezepte.md){ .md-button } [Auf GitHub](https://github.com/Speicherstadt/abgeholt){ .md-button }

!!! warning "In Entwicklung"
    Abgeholt ist jung. Rezepte brechen, wenn ein Portal sich ändert; dann zeigt der Abruf, in welchem Schritt,
    und ein Agent repariert das Rezept. Prüf die ersten Abrufe eines neuen Rezepts von Hand.

## Rundgang

In der [Demo](https://speicherstadt.org/abgeholt/demo/) kannst du alles selbst ausprobieren, mit Beispieldaten und
ohne Installation.

**Konten**: Anmeldung, letzter Abruf und der nächste Schritt je Portal.

![Konten in Abgeholt: Amazon, Cloudflare, GitHub, Handyvertrag und eBay mit Anmeldung, letztem Abruf und Ergebnis](assets/screenshots/konten-hell.png#only-light)
![Konten in Abgeholt, dunkles Design](assets/screenshots/konten-dunkel.png#only-dark)

**Weitergabe**: Haben anbinden und die Zustellungen im Blick.

![Weitergabe in Abgeholt: Ziel Haben und die Zustellungen mit Stand und letzter Antwort](assets/screenshots/weitergabe-hell.png#only-light)
![Weitergabe in Abgeholt, dunkles Design](assets/screenshots/weitergabe-dunkel.png#only-dark)

**Rezepte**: ein Rezept je Portal, per API oder im Browser.

![Rezepte in Abgeholt: Amazon.de, Cloudflare, eBay.de, GitHub und smartmobil.de mit Art, Version und Beschreibung](assets/screenshots/rezepte-hell.png#only-light)
![Rezepte in Abgeholt, dunkles Design](assets/screenshots/rezepte-dunkel.png#only-dark)

## Warum Abgeholt?

Telefon, Hosting, Amazon, eBay, Cloud-Dienste: Jede Rechnung liegt in einem anderen Portal, hinter einem anderen
Login, im Menü „Konto › Abrechnung › Belege › Herunterladen“. Dienste, die das für dich erledigen, kosten jeden
Monat und wollen dafür deine Passwörter. Abgeholt macht dasselbe auf deinem eigenen Rechner.

- **Einmal einrichten, dann läuft's**: Konto anlegen, einmal anmelden, „Abrufen“. Jede Rechnung kommt genau
  einmal, auch beim hundertsten Abruf.
- **Deine Zugänge bleiben bei dir**: Sitzungen, Tokens und (optional) Passwörter liegen verschlüsselt in deinem
  Datenordner.
- **Ohne KI zur Laufzeit**: Ein Rezept spielt einen festen Weg ab, Schritt für Schritt. Die KI hilft nur beim
  [Schreiben und Reparieren](rezepte-entwickeln.md) der Rezepte.
- **Offen nach allen Seiten**: [REST-API](api.md) mit OpenAPI und [Datei-Webhooks](weitergabe.md) wie bei
  Paperless-ngx.

## Funktionen

| Bereich | Was Abgeholt kann |
|---|---|
| 🔌 [Rezepte](rezepte.md) | Ein Ordner pro Portal: API-Rezepte mit Token, Browser-Rezepte headless im Hintergrund |
| 🔐 [Anmelden](anmelden.md) | Login-Fenster mit der echten Seite des Portals; optional automatisch mit Zugangsdaten und TOTP; Codes per E-Mail aus deinem Postfach, per SMS im Dialog |
| 👥 Konten | Mehrere Konten beim selben Portal, jedes mit eigener Sitzung |
| 📥 Abrufen | Ein Klick holt alles Neue; schon Abgeholtes wird nie doppelt geladen |
| 🧾 Rechnungen | Liste, Vorschau von PDF und E-Rechnungs-XML, Download |
| 📤 [Weitergabe](weitergabe.md) | Datei-Webhook mit Platzhaltern und Wiederholung, Vorlage für Haben |
| 🩺 Fehlerbericht | Rezept, Version und Schritt, wenn ein Abruf bricht |
| 🧩 [REST-API](api.md) | Alles, was die Oberfläche kann, unter `/api/v1` |

## So funktioniert's

```
 Portal ──► Rezept ──► Abgeholt ──► Datei-Webhook ──► Haben, Paperless-ngx, …
          (API oder      (SQLite,      (mit Wiederholung)
           Browser)       Rechnungen)
```

1. Du legst ein **Konto** an: ein Rezept plus dein Zugang (Token oder Anmeldung im Login-Fenster).
2. **Abrufen** startet das Rezept, Browser-Rezepte in einem eigenen, unsichtbaren Chromium mit der Sitzung des
   Kontos.
3. Jede neue Rechnung landet als PDF oder XML in deinem Datenordner und geht an alle eingeschalteten Ziele.
