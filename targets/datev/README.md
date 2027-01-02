# DATEV Upload Mail

Every invoice of the selected accounts is sent as an e-mail to the destination address; DATEV processes only the
attachment. Upload Mail needs a contract for DATEV Unternehmen online
([DATEV help, Doc. 1007550](https://apps.datev.de/knowledge/redirects/v1/hilfe/1007550)). Set it up in DATEV Belege
online under **Konfiguration › Upload Mail › Konfigurieren**.

- **Sender:** a separate mailbox at your provider, not an alias. Each client (Bestand) needs at least one authorised
  sender, confirmed by confirmation e-mail and sign-in; the first sender is added during setup under
  **Konfiguration › Upload Mail › Konfigurieren**, more under **Berechtigte Absender › Absender hinzufügen**.
  DATEV checks the technical sender address (`MAIL FROM`, the envelope) and rejects the e-mail with
  `550 5.7.1 Security policy violation: sender address not authorized` if it is not authorised. Abgeholt also uses
  the sender from the template as `MAIL FROM`, so your provider must allow it and must not replace it. If you clear
  the sender when you edit the destination, Abgeholt sends from the default sender, and DATEV rejects the e-mail if
  that sender is not authorised. See
  [Set up destinations, “To DATEV”](https://speicherstadt.org/abgeholt/ziele-einrichten.html#an-datev).
- **Destination address:** DATEV creates one per client and document type: **Rechnungseingang** automatically, more
  under **Zieladressen für Belegtypen › Belegtyp hinzufügen**. Do not share it with third parties. All accounts are
  selected by default: choose only the accounts whose invoices belong to this client, and add another destination
  for each further client or document type.
- **Formats:** PDF (including ZUGFeRD), TIF and TIFF; 1 to 50 files per e-mail, at most 20 MB in total. Not
  XRechnung/XML, PNG, JPG or CSV. No password protection, no PGP or S/MIME. Abgeholt attaches the fetched file
  unchanged, one per e-mail, converts nothing and checks neither the format nor the 20 MB limit. An XRechnung as XML
  counts as an invoice and is sent, but DATEV rejects it.
- **Delivered** only means the mail server accepted the e-mail. DATEV reports rejected attachments by e-mail to the
  sender; in DATEV you can set this to “Nur bei Fehlern” (only on errors) or “Immer” (always).

Sources: [DATEV help, Doc. 1048780](https://apps.datev.de/knowledge/redirects/v1/hilfe/1048780),
[Doc. 1022975](https://apps.datev.de/knowledge/redirects/v1/hilfe/1022975).

Last checked: 2027-01-02 (built from the DATEV help, not tested with a DATEV account)
