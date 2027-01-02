# DATEV Upload Mail

Every invoice of the selected accounts is sent as an e-mail to a destination address of DATEV Unternehmen online;
DATEV processes only the attachment. You need a contract for DATEV Unternehmen online. Setup step by step:
[Set up destinations, “To DATEV”](https://speicherstadt.org/abgeholt/ziele-einrichten.html#an-datev).

- **Sender:** DATEV only accepts e-mails from a sender you have authorised and confirmed there, and checks the technical
  address (`MAIL FROM`). The destination uses it as the sender, so your account for sending must be allowed to send
  from it. An alias is not enough.
- **Destination address:** one per client (Bestand) and document type. Choose only the accounts that belong to it and
  add another destination for each further one.
- **Formats:** PDF (including ZUGFeRD), TIF and TIFF. Abgeholt sends the file unchanged and does not check the format:
  an XRechnung as XML is sent too, but DATEV rejects it.
- **Delivered** means the mail server accepted the e-mail; DATEV reports rejected attachments by e-mail to the sender.

Last checked: 2027-01-02 (built from the DATEV help, not tested with a DATEV account)
