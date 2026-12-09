# freenet

Holt aus dem **Online-Service** von freenet Mobilfunk (www.freenet.de › Mein Konto › Meine Rechnungen) die
Monatsrechnungen als PDF, von allen Kundenkonten, die zur Anmeldung gehören. Gutschriften kommen mit negativem Betrag.
Den Einzelverbindungsnachweis und die CSV-Dateien lässt es weg.

- **Anmelden:** im Login-Fenster mit E-Mail-Adresse und Passwort des Online-Service (id.freenet.de), oder
  automatisch mit den am Konto hinterlegten Zugangsdaten. Fragt freenet nach einem zweiten Faktor, nimmt das Rezept
  einen Code aus der Authenticator-App (TOTP am Konto), aus der E-Mail von freenet oder fragt nach dem Code aus der
  SMS. Ein Captcha löst es nicht: dann im Login-Fenster anmelden.
- **Zeitraum:** freenet zeigt die Rechnungen der letzten 36 Monate.
- Das Rezept liest die Rechnungsliste über dieselbe Schnittstelle wie die Seite „Meine Rechnungen“ und lädt die
  PDFs mit der Sitzung des Kontos. Es ändert nichts am Vertrag.

Zuletzt geprüft: 2026-12-10
