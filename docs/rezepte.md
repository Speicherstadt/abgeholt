---
description: The recipes of Abgeholt – Cloudflare and Bitwarden via API, GitHub, Amazon.de, eBay.de, smartmobil.de, Google, Claude, AliExpress, Temu, Bambu Lab, Tesla, CHECK24 and ddownload in the browser – with requirements.
---

# Recipes

A recipe fetches the invoices of one portal. Each one lives in its own folder under
[`recipes/`](https://github.com/Speicherstadt/abgeholt/tree/main/recipes) with a README on the requirements.

```mermaid
flowchart LR
  Portal["🌐 Portal"] -->|"API or browser"| Rezept["📜 Recipe"]
  Rezept --> App["📥 Abgeholt<br/>Invoices in the data folder"]
  App -->|"File webhook"| Ziele["🗄️ Belegt, 📒 Haben …"]
  Du(["👤 you"]) -.->|"sign in once"| Portal
```

In the app, **Recipes** shows a catalog: search, filters (All, In use, Own, Browser, API), one card per portal,
and in the details the README and “Add account”. On top come your own recipes from your data folder
([Developing recipes › From the app](rezepte-entwickeln.md#aus-der-app)); the same ID overrides a built-in one.

![Recipes in Abgeholt as a catalog: search, filters and one card per portal](assets/screenshots/rezepte-hell.png#only-light)
![Recipes in Abgeholt as a catalog: search, filters and one card per portal](assets/screenshots/rezepte-dunkel.png#only-dark)

Recipes for German portals (“(DE)” or “.de” in the name, ID ending in `-de`) read the German page of their portal
and are for German accounts; they may not work with an account from another country. A recipe for your country is welcome: your agent builds it with you
([Developing recipes](rezepte-entwickeln.md)).

| Portal | Type | What is fetched | Sign-in |
|---|---|---|---|
| [Cloudflare](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/cloudflare) | API | Invoices of all accounts the token can see | API token with “Read billing info” (Account › Billing › Read) |
| [GitHub](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/github) | Browser | Invoices from the payment history, the receipt for refunds | Login window or automatically with password and TOTP |
| [Amazon.de](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/amazon-de) | Browser | Invoices and credit notes per order | Login window |
| [eBay.de](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/ebay-de) | Browser | Invoices from business sellers, printed as PDF | Login window |
| [smartmobil.de](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/smartmobil-de) | Browser | Monthly invoices from the Servicewelt | Login window (Servicewelt login) |
| [Google (DE)](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/google-de) | Browser | Invoices from the payments center (pay.google.com): Google One with Gemini, Play, Store | Login window |
| [Claude](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/claude) | Browser | Invoices of the Claude subscription (Pro, Max), PDF from Stripe | Login window |
| [AliExpress](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/aliexpress) | Browser | Receipt for every paid order (payment, taxes, customs), printed as PDF | Login window |
| [Temu](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/temu) | Browser | Receipt for every paid order, printed as PDF | Login window |
| [Bambu Lab (DE)](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/bambulab-de) | Browser | Invoices and credit notes from the EU Store | Login window |
| [Tesla (DE)](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/tesla-de) | Browser | Deposit and final invoice, credit note, subscription invoices per vehicle | Login window |
| [CHECK24 (DE)](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/check24-de) | Browser | Insurance policy and premium invoice (car), invoices and installments (electricity, gas) | Login window |
| [ddownload](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/ddownload) | Browser | Invoices for premium purchases | Login window |
| [Bitwarden](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/bitwarden) | API | Invoices of the subscription | Personal API key (client_id, client_secret), no master password |

**API recipes** use an interface of the portal and rarely break. **Browser recipes** go where you would click
yourself; if the portal changes its page, the recipe has to follow – the fetch then tells you in which step.

Your portal is missing? Under **Recipes › Create recipe**, your agent builds it with you ([Developing recipes](rezepte-entwickeln.md#aus-der-app)).
