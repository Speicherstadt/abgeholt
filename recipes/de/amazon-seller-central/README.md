# Amazon Seller Central

Holt die Rechnungen über Verkaufsgebühren aus **Finanzen › Steuerdokumente › Rechnungen über Verkaufsgebühren**
als PDF, samt der dort gelisteten Gutschriften (z. B. Merchant VAT Credit Note, Fulfillment by Amazon Tax
Credit Note). Die Seite führt zu vielen Rechnungen zusätzlich eine CSV-Aufschlüsselung; das Rezept lädt nur die
PDF-Zeile. Die Liste zeigt keine Beträge; das Rezept liest Betrag und Währung deshalb aus dem PDF (dafür lädt
es die PDFs im Zeitraum schon beim Auflisten). Gutschriften sind immer negativ, die Währung steht nur dabei,
wenn sie nicht Euro ist.

- **Anmelden:** im Login-Fenster (mit 2FA). Ein automatischer Login ist nicht eingebaut: Amazon fragt bei
  automatisierten Anmeldungen oft ein Captcha oder einen Bestätigungscode ab. Bei mehreren Marktplätzen im
  Login-Fenster den Marktplatz wählen.
- **Umfang:** alle Rechnungen aus der Liste des Kontos, auch für andere Marktplätze (die Rechnungsart und der
  Marktplatz stehen im Titel). Amazon zeigt zunächst die 1.000 neuesten Rechnungen; „Load More“ am Seitenende
  lädt ältere nach, solange der Knopf da ist und die älteste geladene Zeile nicht vor dem Stichtag liegt
  (höchstens 50-mal; ist er danach noch da, bricht der Abruf mit einem Fehler ab).
- **Betrag nicht lesbar:** fehlt der Betrag in einer Rechnung oder ist ihr PDF gerade nicht abrufbar, bleibt
  der Betrag dieser Rechnung leer. Die Rechnung selbst wird trotzdem gelistet.
- **Nicht dabei:** die getrennte Seite „Gutschriften der Verkäufergebühr“ sowie Umsatzsteuerberichte und
  Werberechnungen aus anderen Bereichen von Seller Central.

Zuletzt geprüft: 2026-12-19
