---
description: Die Rezepte von Abgeholt – Cloudflare und Bitwarden per API, GitHub, Amazon.de, eBay.de, smartmobil.de, Google, Claude, AliExpress, Temu, Bambu Lab, Tesla, CHECK24 und ddownload im Browser – mit Voraussetzungen.
---

# Rezepte

Ein Rezept holt die Rechnungen eines Portals. Jedes liegt in einem eigenen Ordner unter
[`recipes/`](https://github.com/Speicherstadt/abgeholt/tree/main/recipes) mit einer README zu den Voraussetzungen.

```mermaid
flowchart LR
  Portal["🌐 Portal"] -->|"API oder Browser"| Rezept["📜 Rezept"]
  Rezept --> App["📥 Abgeholt<br/>Rechnungen im Datenordner"]
  App -->|"Datei-Webhook"| Ziele["📒 Haben, Paperless-ngx …"]
  Du(["👤 du"]) -.->|"einmal anmelden"| Portal
```

In der App steht unter **Rezepte** ein Katalog: Suche, Filter (Alle, In Benutzung, Eigene, Browser, API), je Portal
eine Karte, im Detail die README und „Konto anlegen“. Dazu kommen eigene Rezepte aus deinem Datenordner
([Rezepte entwickeln › Aus der App](rezepte-entwickeln.md#aus-der-app)); gleiche Kennung überdeckt ein eingebautes.

![Rezepte in Abgeholt als Katalog: Suche, Filter und eine Karte je Portal](assets/screenshots/rezepte-hell.png#only-light)
![Rezepte in Abgeholt als Katalog: Suche, Filter und eine Karte je Portal](assets/screenshots/rezepte-dunkel.png#only-dark)

| Portal | Art | Was abgeholt wird | Anmelden |
|---|---|---|---|
| [Cloudflare](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/cloudflare) | API | Rechnungen aller Konten, die das Token sieht | API-Token mit „Rechnungsstellungsinformationen lesen“ (Account › Billing › Read) |
| [GitHub](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/github) | Browser | Rechnungen aus der Zahlungshistorie, bei Erstattungen die Quittung | Login-Fenster oder automatisch mit Passwort und TOTP |
| [Amazon.de](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/amazon-de) | Browser | Rechnungen und Gutschriften je Bestellung | Login-Fenster |
| [eBay.de](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/ebay-de) | Browser | Rechnungen gewerblicher Verkäufer, als PDF gedruckt | Login-Fenster |
| [smartmobil.de](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/smartmobil) | Browser | Monatsrechnungen aus der Servicewelt | Login-Fenster (Servicewelt-Zugang) |
| [Google](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/google) | Browser | Rechnungen aus dem Zahlungscenter (pay.google.com): Google One mit Gemini, Play, Store | Login-Fenster |
| [Claude](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/claude) | Browser | Rechnungen des Claude-Abos (Pro, Max), PDF von Stripe | Login-Fenster |
| [AliExpress](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/aliexpress) | Browser | Beleg jeder bezahlten Bestellung (Zahlung, Steuern, Zoll), als PDF gedruckt | Login-Fenster |
| [Temu](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/temu) | Browser | Quittung jeder bezahlten Bestellung, als PDF gedruckt | Login-Fenster |
| [Bambu Lab](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/bambulab) | Browser | Rechnungen und Gutschriften aus dem EU Store | Login-Fenster |
| [Tesla](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/tesla) | Browser | Anzahlungs- und Abschlussrechnung, Gutschrift, Abo-Rechnungen je Fahrzeug | Login-Fenster |
| [CHECK24](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/check24) | Browser | Versicherungsschein und Beitragsrechnung (Kfz), Rechnungen und Abschläge (Strom, Gas) | Login-Fenster |
| [ddownload](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/ddownload) | Browser | Rechnungen der Premium-Käufe | Login-Fenster |
| [Bitwarden](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/bitwarden) | API | Rechnungen des Abos | Persönlicher API-Schlüssel (client_id, client_secret), kein Master-Passwort |

**API-Rezepte** nutzen eine Schnittstelle des Portals und brechen selten. **Browser-Rezepte** gehen dorthin, wo
du selbst klicken würdest; ändert das Portal seine Seite, muss das Rezept nachziehen – der Abruf sagt dann, in
welchem Schritt.

Dein Portal fehlt? Unter **Rezepte › Rezept erstellen** baut es dein Agent mit dir ([Rezepte entwickeln](rezepte-entwickeln.md#aus-der-app)).
