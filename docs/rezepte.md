---
title: Recipes for invoice portals like Amazon and eBay
description: >-
  All portals Abgeholt can fetch invoices from, such as Amazon, eBay, Google, Tesla or Cloudflare, with what is
  fetched and how you sign in.
---

# Recipes

A recipe fetches the invoices of one portal. Each one lives in its own folder under
[`recipes/`](https://github.com/Speicherstadt/abgeholt/tree/main/recipes) with a README on the requirements: under
`de/` the ones that need a portal's German page (their ID ends in `-de`), under `global/` the others.

```mermaid
flowchart LR
  Portal["🌐 Portal"] -->|"API or browser"| Rezept["📜 Recipe"]
  Rezept --> App["📥 Abgeholt<br/>Invoices in the data folder"]
  App -->|"File webhook"| Ziele["🗄️ Belegt, 📒 Haben …"]
  Du(["👤 you"]) -.->|"sign in once"| Portal
```

In the app, **Recipes** shows a catalog with one card per portal:

- **Find:** search, a filter by country (“Global” for `recipes/global/`) and the filters All, In use, Own, Browser and API.
- **Details:** the recipe's README and “Add account”.
- **Your own recipes** from the data folder come on top ([From the app](rezepte-entwickeln.md#aus-der-app)); the same ID overrides a built-in one.

![Recipes in Abgeholt as a catalog: search, filters and one card per portal](assets/screenshots/rezepte-hell.png#only-light)
![Recipes in Abgeholt as a catalog: search, filters and one card per portal](assets/screenshots/rezepte-dunkel.png#only-dark)

## Global { #global }

For accounts from any country: these recipes don't depend on the language of the portal.

| Portal | Type | What is fetched | Sign-in |
|---|---|---|---|
| [Airbnb](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/global/airbnb) | Browser | For hosts: invoices and credit notes for Airbnb's service fee (none for the stay itself), printed as PDF, up to 12 months back | Login window |
| [Backblaze](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/global/backblaze) | Browser | Paid invoices for Computer Backup and B2 Cloud Storage, printed as PDF | Login window; name and address for the invoice in the account |
| [Bitwarden](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/global/bitwarden) | API | Invoices of the subscription | Personal API key (client_id, client_secret), no master password |
| [Booking.com](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/global/booking) | Browser | The commission invoices from the extranet (Finance), not yet the payout statements and payouts | Login window; needs the Finance permission |
| [ChatGPT](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/global/chatgpt) | Browser | Paid invoices of the ChatGPT subscription, PDF from Stripe; not the OpenAI API | Login window |
| [Claude](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/global/claude) | Browser | Invoices of the Claude subscription (Pro, Max), PDF from Stripe | Login window |
| [Cloudflare](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/global/cloudflare) | API | Invoices of all accounts the token can see | API token with “Read billing info” (Account › Billing › Read) |
| [GitHub](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/global/github) | Browser | Invoices from the payment history of the personal account and of the organizations it owns, the receipt for refunds | Login window or automatically with password and TOTP |
| [Peugeot](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/global/peugeot) | Browser | Invoices of the connected services (Connect One, Connect Plus …) from the Services Store | Login window or automatically with email and password |
| [Proton](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/global/proton) | Browser | Paid invoices of the subscription (Proton VPN, Mail, Pass, Drive) from Account › Subscription › Invoices | Login window |
| [Setapp](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/global/setapp) | Browser | Receipts of the membership (Paddle invoices), printed as PDF | Login window or automatically via MacPaw ID with email and password, or with a one-time code by email |
| [Skool](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/global/skool) | Browser | Invoices of paid community memberships from the payment history, printed as PDF | Login window |
| [Xentra](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/global/xentra) | Browser | Invoices Xentra issues to you (subscription, insurance) and credit notes | Login window |

## Germany { #de }

For German accounts: these recipes read the German page of their portal (ID ending in `-de`) and may not work with an
account from another country.

| Portal | Type | What is fetched | Sign-in |
|---|---|---|---|
| [AliExpress](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/de/aliexpress) | Browser | Receipt for every paid order (payment, taxes, customs), printed as PDF | Login window |
| [Amazon.de](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/de/amazon) | Browser | Invoices and credit notes per order, personal and Amazon Business accounts; a personal account may be set to German or English | Login window |
| [Amazon Seller Central – Verkaufsgebühren](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/de/amazon-seller-central) | Browser | Seller fee invoices, credit notes and CSV breakdowns from Tax Documents | Login window |
| [Bambu Lab](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/de/bambulab) | Browser | Invoices and credit notes from the EU Store | Login window |
| [BRUdirekt](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/de/brudirekt) | Browser | PDF documents from BRUNATA-METRONA's user portal: statements and the interim consumption report (UVI) | Login window |
| [CHECK24](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/de/check24) | Browser | Insurance policy and premium invoice (car), invoices and installments (electricity, gas) | Login window |
| [ddownload](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/de/ddownload) | Browser | Invoices for premium purchases | Login window |
| [dm](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/de/dm) | Browser | Receipts of purchases in the store from Meine Einkäufe, no online orders | Login window |
| [eBay.de](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/de/ebay) | Browser | Invoices from business sellers, printed as PDF | Login window |
| [freenet](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/de/freenet) | Browser | Monthly mobile invoices and credit notes from the Online-Service (Mein Konto › Meine Rechnungen), for all customer accounts of the login | Login window or automatically with email and password (second factor by TOTP, email code, SMS or call) |
| [Globus](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/de/globus) | Browser | Receipts of purchases in the store from Mein Globus (Digitaler Kassenbon) | Login window |
| [Google](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/de/google) | Browser | Invoices from the payments center (pay.google.com): Google One with Gemini, Play, Store | Login window |
| [handyvertrag.de](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/de/handyvertrag) | Browser | Monthly invoices from the customer account | Login window |
| [NetCologne](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/de/netcologne) | Browser | Monthly internet and phone invoices from MeineKundenwelt | Login window |
| [o2](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/de/o2) | Browser | Monthly invoices from Mein o2 (mobile and o2 Home), up to 24 months back | Login window or automatically with password and security code by email |
| [sim.de](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/de/sim) | Browser | Monthly invoices from the Servicewelt | Login window or automatically with username and password (Servicewelt login) |
| [smartmobil.de](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/de/smartmobil) | Browser | Monthly invoices from the Servicewelt | Login window (Servicewelt login) |
| [Temu](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/de/temu) | Browser | Receipt for every paid order, printed as PDF | Login window |
| [Tesla](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/de/tesla) | Browser | Deposit and final invoice, credit note, subscription invoices per vehicle | Login window |
| [VWFS FleetOnline](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/de/vwfs-fleetonline) | Browser | Leasing and fleet invoices, credit notes and payment reminders from the Postbox | Login window |

**API recipes** use an interface of the portal and rarely break. **Browser recipes** go where you would click
yourself; if the portal changes its page, the recipe has to follow – the fetch then tells you in which step.

Your portal or your country is missing? Under **Recipes › Create recipe**, your agent builds the recipe with you
([Developing recipes](rezepte-entwickeln.md#aus-der-app)); a recipe for another country goes into a folder of its own
(`recipes/uk/…`).
