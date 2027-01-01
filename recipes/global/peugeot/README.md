# Peugeot

Invoices for your Peugeot connected services as PDF.

Fetches the invoices of Peugeot's connected services (Connect One, Connect Plus and other subscriptions bought in
the Peugeot Services Store) from **My account › My invoices** at `account.services-store.peugeot.com`. Works for
accounts from every country: the recipe reads the list and the PDFs from the page's data, not its text. Invoices
from the dealer or for the car itself are not in this list. Amounts in a currency the recipe does not recognise
(such as a bare “kr”) stop the fetch with “unknown currency”: please report it.

- **Account:** a Peugeot ID (MyPeugeot) with at least one subscription from the Services Store.
- **Sign-in:** in the login window (Peugeot ID at `id-dcr.peugeot.com`), or automatically with email and
  password. A sign-in did not last until the next morning in a test, so store email and password: Abgeholt
  then signs in again by itself before each fetch. Without them you log in in the login window again. If
  Peugeot shows a captcha, log in in the login window.
- **By e-mail:** Peugeot currently does not send these invoices as an attachment.

Last checked: 2027-01-01
