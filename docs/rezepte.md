---
description: Die Rezepte von Abgeholt – Cloudflare per API, GitHub, Amazon.de, eBay.de, smartmobil.de, Google, Claude und AliExpress im Browser – mit Voraussetzungen.
---

# Rezepte

Ein Rezept holt die Rechnungen eines Portals. Jedes liegt in einem eigenen Ordner unter
[`recipes/`](https://github.com/Speicherstadt/abgeholt/tree/main/recipes) mit einer README zu den Voraussetzungen.

| Portal | Art | Was abgeholt wird | Anmelden |
|---|---|---|---|
| [Cloudflare](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/cloudflare) | API | Rechnungen aller Konten, die das Token sieht | API-Token mit „Rechnungsstellungsinformationen lesen“ (Billing Read) |
| [GitHub](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/github) | Browser | Rechnungen aus der Zahlungshistorie, bei Erstattungen die Quittung | Login-Fenster oder automatisch mit Passwort und TOTP |
| [Amazon.de](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/amazon-de) | Browser | Rechnungen und Gutschriften je Bestellung | Login-Fenster |
| [eBay.de](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/ebay-de) | Browser | Rechnungen gewerblicher Verkäufer, als PDF gedruckt | Login-Fenster |
| [smartmobil.de](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/smartmobil) | Browser | Monatsrechnungen aus der Servicewelt | Login-Fenster (Servicewelt-Zugang) |
| [Google](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/google) | Browser | Rechnungen aus dem Zahlungscenter (pay.google.com): Google One mit Gemini, Play, Store | Login-Fenster |
| [Claude](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/claude) | Browser | Rechnungen des Claude-Abos (Pro, Max), PDF von Stripe | Login-Fenster |
| [AliExpress](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/aliexpress) | Browser | Beleg jeder bezahlten Bestellung (Zahlung, Steuern, Zoll), als PDF gedruckt | Login-Fenster |

**API-Rezepte** nutzen eine Schnittstelle des Portals und brechen selten. **Browser-Rezepte** gehen dorthin, wo
du selbst klicken würdest; ändert das Portal seine Seite, muss das Rezept nachziehen – der Abruf sagt dann, in
welchem Schritt.

Dein Portal fehlt? [Schreib ein Rezept](rezepte-entwickeln.md).
