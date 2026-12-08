# Xentra

Holt die Rechnungen, die Xentra an dein Konto stellt, aus **Abrechnung › Rechnungen** (`app.myxentra.com/billing`):
die Rechnungen zum Abonnement und zu Versicherungen sowie Gutschriften, jeweils das PDF aus Chargebee. Gutschriften
erscheinen mit negativem Betrag.

- **Anmelden:** im Login-Fenster, mit E-Mail-Adresse und Passwort. Ein automatischer Login ist nicht eingebaut
  (die Anmeldeseite prüft mit Cloudflare auf Bots). „Mit E-Mail-Link anmelden“ geht hier nicht, weil der Link in
  deinem normalen Browser aufgeht.
- **Konto:** das Hauptkonto. Ein Unterkonto sieht in Xentra keine Abrechnung.
- **Nur lesen:** Das Rezept öffnet die Abrechnung, klickt den Reiter „Rechnungen“ an und lädt die PDFs wie der Knopf
  „PDF herunterladen“. An Abonnement, Zahlungsart und Einstellungen ändert es nichts.
- **Gästenamen:** Positionen einer Rechnung können Namen von Gästen nennen. Das Rezept übernimmt sie nicht in Titel
  oder Protokoll; im PDF selbst stehen sie so, wie Xentra es ausstellt.
- **Stornierte und vorläufige Rechnungen** lädt es nicht.
- **Nicht abgedeckt:** die beiden Archive im selben Reiter („Transaktionsgebühren (Stellar-Archiv)“ und die älteren
  Provisionsrechnungen) sowie die Rechnungen, die du selbst an Gäste stellst.

Zuletzt geprüft: 2026-12-08
