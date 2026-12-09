# Airbnb

Fetches Airbnb's host service fee invoices and credit notes for hosts – not the stay itself, which Airbnb doesn't
invoice.

The recipe saves no receipts of your guests. Airbnb shows each invoice only as a web page, under
**Account › Taxes › Tax documents › Invoices** (“Steuerdokumente › Rechnungen” in German); the recipe prints it as
PDF. A credit note has a negative amount and is saved as a document of its own, alongside its invoice.

- **Sign-in:** in the login window. Automatic login is not built in.
- **Period:** Airbnb offers the last 12 **completed** months, by booking date. Every fetch reads all of them, so
  documents of bookings made in the current month arrive after it has ended, and credit notes for bookings made more
  than 12 months ago can be missing.
- **How it reads:** for every offered month the recipe downloads the table export (CSV, by booking date), as you
  would by hand. The export names the booking date, not the issue date; for the issue date the recipe opens the
  invoice. A fetch takes a few minutes, longer with many bookings, and Airbnb is slow at times.
- **Guest data:** the export also lists booking codes, listings and addresses. The recipe keeps none of it; only
  the invoice as Airbnb shows it (which names the booking code) is saved.
- **Older entries without a link** to a single invoice are left out; the fetch log says how many.
- **Read only:** in the download dialog the recipe only chooses reference date, file type and month.
- **Fails rather than finds nothing:** for a host who has no completed month yet, and for an account without
  Airbnb's tax documents page for hosts, the fetch fails with a message.
- **Not covered:** documents you get as a co-host, payout and earnings reports, and your own trips as a guest.

Last checked: 2026-12-09
