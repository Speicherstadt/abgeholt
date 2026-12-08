# Temu

Holt aus **Deine Bestellungen** zu jeder bezahlten Bestellung die **Quittung** als PDF (hinter „Quittung ansehen“ an
der Bestellung): Artikel, Händler, Versand, Einfuhrabgaben und enthaltene Umsatzsteuer. Das Rezept druckt die Seite.

- **Anmelden:** im Login-Fenster. Ein automatischer Login ist nicht eingebaut: Temu fragt bei automatisierten
  Anmeldungen oft ein Captcha oder einen Code ab.
- **Keine Quittung:** für unbezahlte und stornierte Bestellungen; das Protokoll nennt ihre Anzahl.
- **Bestellungen unvollständig:** Meldet Temu ältere Bestellungen, die das Rezept nicht laden kann, endet der Abruf
  mit einem Fehler statt als erfolgreich.
  - Kommen beim Scrollen keine neuen: noch einmal abrufen.
  - Hört das Rezept nach 60 Runden Nachladen auf, hilft das nicht. Lege ein neues Konto mit späterem Startdatum an,
    oder starte den Abruf über die API (`POST /accounts/{id}/runs`) mit späterem `since`. Quittungen von vor diesem
    Datum holt der Abruf dann nicht.
- **Rechnung des Händlers:** Die Artikel verkaufen Dritthändler; eine Rechnung des Händlers gibt es nur auf Anfrage.

Zuletzt geprüft: 2026-12-01
