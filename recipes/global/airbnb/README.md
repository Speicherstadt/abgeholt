# Airbnb

For hosts: the invoices and credit notes Airbnb issues to you for its host service fee. Airbnb issues no invoice for
the stay itself, so there is none to fetch, and nothing for guests.

They come from **Account › Taxes › Tax documents › Invoices** (“Steuerdokumente › Rechnungen” in German). Airbnb
shows each one only as a web page; the recipe prints it as PDF. A credit note has a negative amount and is kept
besides its invoice.

- **Sign-in:** in the login window. Automatic login is not built in.
- **Period:** at most the last 12 **completed** months, which is all Airbnb offers. Invoices of the current month
  arrive with the first fetch after it has ended.
- **How it reads:** for every offered month the recipe orders the table export (CSV, by booking date) in the dialog,
  as you would by hand, and opens each new invoice linked there. Reading twelve months takes a few minutes, Airbnb is
  slow at times.
- **Guest data:** the export also lists booking codes, listings and addresses. The recipe keeps none of it; only
  the invoice as Airbnb shows it (which names the booking code) is saved.
- **Older entries without a link** to a single invoice are left out; the fetch log says how many.
- **Read only:** the recipe only chooses reference date, file type and month in the download dialog.
- **Not covered:** documents you get as a co-host, payout and earnings reports, and your own trips as a guest.

Last checked: 2026-12-09
