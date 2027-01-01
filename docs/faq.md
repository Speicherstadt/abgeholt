---
title: "FAQ: cost, passwords, security, servers"
description: >-
  Answers about Abgeholt: what it costs, whether you must give it a password, running on a server, security, terms
  of use and whether you need Haben.
---

# FAQ

## What does Abgeholt cost? { #was-kostet-abgeholt }

Nothing (AGPL-3.0). It runs on your computer or server; AI costs only arise when writing recipes, not when
fetching.

## Do I have to give Abgeholt my password? { #muss-ich-abgeholt-mein-passwort-geben }

No. The default is the [login window](anmelden.md): Abgeholt only stores the session. Storing credentials, or
fetching them from a [credential source](zugangsdaten-quellen.md), is optional and only needed to sign in again by itself
([how](anmelden.md#zugangsdaten-hinterlegen-optional)). Credentials you enter are stored
encrypted; the API never hands out password and TOTP secret, and the user name only to the interface; with a source, Abgeholt stores only the template and the reference.

## What happens when a portal redesigns its page? { #was-passiert-wenn-ein-portal-seine-seite-umbaut }

Then the fetch breaks in a named step, for example “amazon-de 1.0.0, Schritt ‚Bestellungen lesen‘”. With this
error report, an agent repairs the recipe ([Developing recipes](rezepte-entwickeln.md)). API recipes break much
less often; that's why they are the first choice.

## Does it also run on a server without a screen? { #lauft-das-auch-auf-einem-server-ohne-bildschirm }

The fetches do, they run headless. Only the login window needs a screen
([signing in on a server](anmelden.md#auf-einem-server)).

## Is this allowed? { #ist-das-erlaubt }

You fetch your own invoices from your own accounts, just as you would by hand. The portals' terms of use still
apply; some exclude automated access. Read them for the portals you use.

## Is it secure? { #ist-das-sicher }

The code is open; there has been no independent audit so far.

- **Encrypted:** sessions, tokens, credentials and webhook headers (AES-256-GCM, in your data folder), never handed out by the API.
- **Local:** Abgeholt only listens on 127.0.0.1 and rejects other websites ([details](daten-und-sicherheit.md)).
- **Your own recipes are code:** they run without a sandbox with Abgeholt's permissions.
- **Tokens:** “Develop recipes” is never preselected, and deleting recipes only works in the interface ([why](ki-assistenten.md#sicherheit)).
- **Vulnerabilities:** please report or fix them as described in
  [SECURITY.md](https://github.com/Speicherstadt/abgeholt/blob/main/SECURITY.md).

## Is Abgeholt developed with AI? { #wird-abgeholt-mit-ki-entwickelt }

Yes, with coding agents, but not unchecked: every change comes with tests, the
[Werkbank](https://github.com/Speicherstadt/werkbank) checks the rules on the pull request, and a human merges.
Every recipe is tested on the real portal. There is no AI at runtime.

## Do I need Haben? { #brauche-ich-haben }

No. The invoices are in your data folder and in the app, and the [file webhook](weitergabe.md) delivers to any
destination with an upload interface. With [Haben](https://haben.app/) it's just especially easy.

<span id="bewusst-nicht-in-abgeholt"></span>Abgeholt deliberately imports no e-mail and reads no invoice data, and it is
no document archive: it only avoids fetching the same invoice twice. [Haben](https://haben.app/) does the rest,
including fetching receipts via IMAP.

Without Haben, a mailbox rule [forwards invoices that arrive by e-mail](per-e-mail.md#rechnungen-per-mail).

## And GetMyInvoices? { #und-getmyinvoices }

GetMyInvoices is a cloud service with a subscription. Its desktop app fetches on your computer too, since portals
often block data centers, and the invoices then end up in its cloud.

Abgeholt is open source and free and needs no account with us. It keeps the invoices in your data folder and sends them
where you want by file webhook. Recipes are open, and your own AI agent builds a missing one.
