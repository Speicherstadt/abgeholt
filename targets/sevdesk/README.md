# sevDesk

Every invoice of the selected accounts is sent as an e-mail to the Autobox, `autobox@sevdesk.email`; sevDesk saves the
attachment as a draft receipt ([Belege erfassen, “Per E-Mail”](https://hilfe.sevdesk.de/de/articles/9453113-belege-erfassen)).

- **Sender:** sevDesk only accepts receipts from the address you are registered with (in sevDesk under
  **Einstellungen › Benutzer**). The destination uses it as the sender, so your account for sending must be allowed to
  send from it. Before you edit the destination, see
  [Set up destinations, “To sevDesk”](https://speicherstadt.org/abgeholt/ziele-einrichten.html#an-sevdesk).
- **Formats:** the sevDesk help lists PDF, PNG and JPG for uploading by hand (section 2), not for e-mail (section 5).
  Whether the Autobox accepts e-invoices as XML is not documented.
- **Delivered** means the mail server accepted the e-mail; whether sevDesk created the draft only shows in sevDesk.

Last checked: 2026-12-14 (tested with a sevDesk account: a PDF invoice arrived as a draft receipt)
