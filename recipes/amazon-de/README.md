# Amazon.de

Fetches the invoices and credit notes for every order from **Meine Bestellungen** (Your Orders) as PDF (link
“Rechnung” (invoice) on the order).

- **Sign-in:** in the login window (with 2FA). Automatic login is not built in: Amazon often asks for a captcha
  or a confirmation on automated sign-ins.
- **Without invoice:** orders from marketplace sellers who have not uploaded an invoice yet are skipped by the
  recipe; a later fetch picks them up (it looks back 31 days).
- **Not covered:** digital orders (Kindle, Prime Video, apps), Amazon Business (there would be
  an API for that).

Zuletzt geprüft: 2026-12-01
