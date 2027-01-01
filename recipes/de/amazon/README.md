# Amazon.de

Rechnungen und Gutschriften zu deinen Bestellungen als PDF.

Holt aus **Meine Bestellungen** zu jeder Bestellung die Rechnungen und Gutschriften als PDF (Link
„Rechnung“ an der Bestellung). Für Privatkonten und **Amazon Business**; ein Business-Konto erkennt das Rezept selbst.

- **Anmelden:** im Login-Fenster (mit 2FA). Ein automatischer Login ist nicht eingebaut: Amazon fragt
  bei automatisierten Anmeldungen oft ein Captcha oder eine Bestätigung ab.
- **Business-Konto:** Es gilt der Filter, den „Meine Bestellungen“ beim Öffnen zeigt (beim Admin „Alle Bestellungen“).
  - Noch nicht geprüft: Konten mit mehreren Nutzern und Business-Konten auf Englisch.
  - Nicht dabei: Sammelrechnungen für den Kauf auf Rechnung.
  - Warum nicht die Amazon Business API: Der Zugang braucht eine
    [Freigabe durch Amazon](https://docs.business.amazon.com/docs/onboarding-overview), und die müsste wohl jeder Nutzer selbst beantragen.
- **Ohne Rechnung:** Bestellungen bei Marktplatz-Händlern, die noch keine Rechnung hochgeladen haben,
  überspringt das Rezept; ein späterer Abruf holt sie nach (er schaut 31 Tage zurück).
- **Kontosprache:** Deutsch oder Englisch; das Rezept liest Datum, Summe und Rechnungs-Links in beiden
  Sprachen. Nach einem Wechsel der Sprache lädt der nächste Abruf die Rechnungen einmal neu.
- **Doppelt nach einer neuen Rechnung:** Amazon nummeriert mehrere Rechnungen einer Bestellung durch. Kommt später eine
  dazu, lädt der nächste Abruf die schon geholten Rechnungen dieser Bestellung einmal neu.
- **Abos:** Karten „ABONNEMENT ABGERECHNET AM“ (Nummer D01-…) zählen mit ihrem Abrechnungsdatum.
- **Nicht abgedeckt:** digitale Bestellungen (Kindle, Prime Video, Apps).

Zuletzt geprüft: 2027-01-01
