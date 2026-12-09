# Peugeot

Fetches the invoices of Peugeot's connected services (Connect One, Connect Plus and other subscriptions bought in
the Peugeot Services Store) from **My account › My invoices** at `account.services-store.peugeot.com`. Works for
accounts from every country: the recipe reads the list and the PDFs from the page's data, not its text. Invoices
from the dealer or for the car itself are not in this list. Amounts in a currency the recipe does not recognise
(such as a bare “kr”) stop the fetch with “unknown currency”: please report it.

- **Account:** a Peugeot ID (MyPeugeot) with at least one subscription from the Services Store.
- **Sign-in:** in the login window (Peugeot ID at `id-dcr.peugeot.com`), or automatically with email and
  password. Peugeot's sign-in cookie lasts 30 days, with or without **Keep me logged-in**; after that the
  automatic login signs in again. If Peugeot shows a captcha, log in in the login window.

Last checked: 2026-12-10
