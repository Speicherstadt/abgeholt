---
title: Forward invoices by webhook or e-mail
description: >-
  Send every new invoice on to Belegt, Haben, Lexware Office, sevDesk or your own app, choose which accounts and
  kinds each gets and see failed deliveries.
---

# Forwarding

**Jump to:** [first fetch question](#erster-abruf) · [which accounts](#konten-je-ziel) · [which kinds](#arten-je-ziel) · [did it arrive?](#wiederholung)

Abgeholt sends every new document to your destinations: as a file upload (a `multipart/form-data` POST) or as an
e-mail with the file attached.

1. **Add a destination** under **Forwarding › Add destination**.
2. **Choose** its [accounts](#konten-je-ziel) and [kinds](#arten-je-ziel) of documents.
3. **Answer the question** after the [first fetch](#erster-abruf) of a new account.
4. **Check** under **Deliveries** that the files arrived ([retries](#wiederholung)).

![Forwarding in Abgeholt: destinations with the accounts each one gets and the delivery that is still waiting](assets/screenshots/weitergabe-hell.png#only-light)
![Forwarding in Abgeholt, dark theme](assets/screenshots/weitergabe-dunkel.png#only-dark)

## Where documents can go { #vorlagen }

A document goes to every enabled destination that gets its account and its kind. The button **Send existing** on a
destination sends it all documents fetched so far that match; for e-mail it first asks with the number of e-mails.

| Destination | How |
| --- | --- |
| <span id="an-belegt"></span>[Belegt](ziele-einrichten.md#an-belegt) | Template: document archive |
| <span id="an-haben"></span>[Haben](ziele-einrichten.md#an-haben) | Template: bookkeeping |
| <span id="an-lexware-office"></span>[Lexware Office](ziele-einrichten.md#an-lexware-office) | Template: bookkeeping |
| <span id="an-sevdesk"></span>[sevDesk](ziele-einrichten.md#an-sevdesk) | Template: e-mail to the Autobox |
| <span id="ein-ziel-anlegen"></span>[Other app with an upload](ziele-einrichten.md#ein-ziel-anlegen) | Webhook, for example Paperless-ngx |
| <span id="per-e-mail"></span>[Any e-mail address](per-e-mail.md) | One e-mail per document |

<span id="platzhalter"></span><span id="rechnungen-per-mail"></span>URL, subject and parameters can carry
[placeholders](ziele-einrichten.md#platzhalter). Invoices that already arrive by e-mail need
[only a mailbox rule](per-e-mail.md#rechnungen-per-mail).

## The first fetch of a new account { #erster-abruf }

The first fetch often brings a whole year of documents. So they don't all go out unasked, a new account holds them
back until you answer.

Under **Accounts**, the account then shows:

> Fetched 3 documents from Telekom. Send them to “Bookkeeping” and “Tax advisor”?

- **Send** sends every held document once to each destination named that gets its kind.
- **Don't send, only future ones** sends nothing. The documents stay, and **Send existing** on a destination still sends them.
- **One answer is enough.** It releases the account for good; everything after it goes out as usual, without a second question.

??? note "Which destinations the question names, and when it appears"

    - **Named** are the enabled destinations that get the account and at least one kind of the held documents right now, sorted by name.
    - **No such destination:** the question doesn't show. It appears as soon as one is added, enabled, ticked for the account or given the kind.
    - **Held** are all documents up to and including the first successful fetch, also those from failed fetches before it.
    - **Later documents** go out as usual even while the question is open.
    - **Notification:** a desktop notification appears once per account, at the end of the first fetch (also a scheduled one) after which the question shows.
    - **Added later:** if it only shows because you changed a destination, the notification comes at the end of the next fetch.
    - **Dot:** while the question shows, the dot next to **Accounts** in the navigation is on.

??? note "Special cases when you answer"

    - **Already delivered:** **Send** doesn't send a document again that already has a delivery there, for example from **Send existing**.
    - **Destination gone:** if at the click no enabled destination gets the account and the kind, **Send** sends nothing, says so and doesn't count.
    - **Destinations at the click:** documents go to the destinations as they are at that moment.
    - **During a fetch:** an answer also releases the account while a fetch of it is still running.
    - **Send existing** while the question is open sends everything to that destination; the question stays.
    - **API and assistants:** you can answer through the [API](api.md#erster-abruf). AI assistants see the question but can't answer it.
    - **Older accounts** from before this question are released and send as before, also without a successful fetch.

## Which accounts a destination gets { #konten-je-ziel }

Each destination gets either **all accounts**, including ones you add later, or only the ticked ones. A new
destination starts with **All accounts, including future ones**; without a tick it can't be saved.

!!! warning "Removing accounts discards open deliveries"

    Waiting and failed deliveries to the destination are discarded if you:

    - **untick an account:** those of its documents. Abgeholt asks first with their number; cancelling changes nothing.
    - **leave “all accounts”:** also those of documents whose account was deleted. The question says how many.
    - **delete an account:** its open deliveries to destinations without all accounts.

    Delivered ones stay under **History**. Ticking never asks.

Change it from either side; every click saves right away:

- **Under Forwarding:** each destination shows its accounts; **change** next to them opens the ticks.
- **Under Accounts:** each account shows under **Goes to** its destinations. A click opens a tick per destination.

| Tick “All accounts” | Meaning | A click |
|---|---|---|
| ticked | all accounts, including future ones | unticks all accounts |
| dash | some accounts; new ones aren't added | ticks all accounts |
| empty | no account: the destination gets nothing | ticks all accounts |

??? note "Ticks and deleted accounts"

    - **One account unticked from “all”:** you get the dash, and future accounts no longer come along. With only one account, the tick is empty.
    - **Every account ticked** one by one gives the full tick again.
    - **A deleted account** drops out of every choice. Its documents stay without an account and go only to destinations with all accounts.
    - **No account left:** the destination shows “No account selected” and gets nothing.
    - **Older destinations** from before this choice get all accounts.

## Which kinds a destination gets { #arten-je-ziel }

A recipe can fetch more than invoices, for example payout statements. In the form of a destination, **Kinds** has a
checkbox per kind; the card lists the chosen ones.

!!! warning "Unticking a kind discards open deliveries"

    Waiting and failed deliveries of that kind to the destination are discarded, after Abgeholt asks with their number.
    Delivered ones stay under **History**.

- **Default:** only **Invoice**, also for destinations from before this choice.
- **More kinds** such as **Payout** appear once a recipe declares them.
- **No tick** means the destination gets nothing of that kind.
- **Ticking** never asks and never sends old documents by itself.
- **Send existing** respects the kinds too, and so does the number it names beforehand.
- The [first-fetch question](#erster-abruf) counts only held documents that would go to an enabled destination.
- **CSV documents** download as CSV without a preview; invoices remain PDF or XML.

## Did it arrive? Deliveries and retries { #wiederholung }

| Response of the destination | Result |
|---|---|
| 2xx | delivered |
| 409 | delivered: the destination already has the file (this is how Belegt and Haben report it) |
| 5xx, 408, 425, 429, no connection | new attempt after 1 min, 5 min, 30 min, 2 h, 6 h, 24 h; then failed |
| other 4xx, for example 401 (token expired) | failed, no further attempt |

Under **Deliveries** you see failed and waiting ones with the last response and the next attempt. **Send now** sends
one right away and says whether it arrived. Delivered ones are folded up under **History**; each of the three states shows its newest 200.

??? note "E-mail destinations and deliveries that can't be prepared"

    - **SMTP decides** (RFC 5321): `250` is delivered; a temporary error (`4xx`, no connection, no sending account yet) is retried on the same schedule.
    - **Permanent errors** (`5xx`, for example `550` unknown recipient or `535` wrong password) fail right away.
    - **Response:** it shows only the code and the server's text.
    - **Can't be prepared** (invoice file missing, headers not decryptable, request can't be built): fails right away, the other deliveries go on.
