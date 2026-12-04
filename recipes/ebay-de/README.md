# eBay.de

Fetches the invoices of commercial sellers from **Mein eBay › Käufe** (My eBay › Purchases): orders with
“Rechnung ansehen” (view invoice). eBay shows the invoice as a page; the recipe prints it as PDF. If the seller
uploaded a PDF themselves, it takes that one. Purchases from private sellers have no invoice and are skipped.

- **Sign-in:** in the login window.
- **Printing as PDF** only works headless (the way Abgeholt fetches), not in the developer profile via CDP.
- **Not covered:** sales (eBay fee invoices in the Seller Hub).

Zuletzt geprüft: 2026-12-01
