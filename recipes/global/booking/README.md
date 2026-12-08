# Booking.com

For hosts and properties: fetches the invoices Booking.com issues to your property (commission) from the extranet
under **Finance › Invoices**, tab **Payments to Booking.com**, as PDF. All years are covered; Booking.com decides the
language of the PDF.

- **Sign-in:** in the login window, including the second factor. Automatic login is not built in. Booking.com asks
  for confirmation again from time to time; then the fetch asks you to click **Sign in**. If that happens in the
  middle of a fetch, the fetch fails with this message and the next one fetches the rest.
- **Permission:** the login needs access to **Finance** for the property. Without it the fetch fails with a message
  instead of reporting “no invoices”.
- **Several properties:** the recipe fetches the invoices of every property linked on the group homepage. If the
  Finance permission is missing for some of them, the others are still fetched and the fetch reports the missing
  ones as errors. Compare the number of properties in the log on your first fetch: this has only been checked with
  a single property.
- **Not covered (yet):** payout statements and payouts (PDF and CSV), that is everything under
  **Payments from Booking.com** and **Payouts**.
- **Read only:** the recipe opens pages and downloads PDFs; it clicks nothing and changes nothing.

Last checked: 2026-12-09
