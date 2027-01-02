---
title: Send invoices on by e-mail
description: >-
  Let Abgeholt send each invoice as an e-mail attachment, set up the sending account once, and forward invoices
  that already arrive in your mailbox.
---

# Forward by e-mail

Abgeholt can send every document of the chosen accounts and kinds as its own e-mail, the file attached. That is how
you reach apps that take receipts by e-mail, such as the [sevDesk Autobox](ziele-einrichten.md#an-sevdesk). Some
only accept messages from a sender you registered there.

!!! warning "Many providers replace a foreign sender"

    Many providers, Gmail for example, reject or rewrite a sender other than the account's address. Use a different
    sender only if your provider allows it for your account.

1. Set up the [account for sending](#versandkonto), once for all e-mail destinations, then check it there with **Send test e-mail** (it goes to your own address).
2. Under **Forwarding › Add destination › E-mail**, enter the recipient.

| Field | Meaning |
|---|---|
| Recipient | One e-mail address |
| Subject, Text | With [placeholders](ziele-einrichten.md#platzhalter) |
| Different sender | Optional; empty means the default sender, without one the account's address |

## Choose the account for sending { #versandkonto }

Set it under **Settings › Forwarding › Sending by e-mail**:

- **Your mailbox** for [one-time codes](anmelden.md#codes-wahrend-eines-abrufs): user and password are read from there, so a new password is entered only once.
- **Own account with password:** user name and password for any SMTP server.
- **Own account with Microsoft:** **Connect with Microsoft** for Outlook.com and Microsoft 365; it needs no mailbox ([how](microsoft-postfach.md#microsoft-send)).

The SMTP server of your mailbox follows its provider template. A mailbox [connected with
Microsoft](microsoft-postfach.md) sends with the same connection.

**Default sender** (optional) applies to every e-mail destination without its own sender. While no account is set
up, the destination dialog links to these settings in a new tab, so your entries stay.

??? note "Mailbox without a provider template, ports and passwords"

    - **Own server needed:** a mailbox without a template needs its server for sending; enter the mailbox password once more, since it is sent there.
    - **Mailbox moved:** if its IMAP server changes, Abgeholt sends nothing until you enter the sending server again.
    - **Same IMAP server:** a new user or password changes nothing.
    - **Microsoft:** personal addresses (Outlook.com, Hotmail, Live, MSN) use `smtp-mail.outlook.com`, Microsoft 365 `smtp.office365.com`, both port 587.
    - **Encryption:** port 465 uses TLS from the start, every other port requires STARTTLS.
    - **Test:** **Send test e-mail** sends from the default sender to the account's own address.
    - **Secrets:** user, password and Microsoft tokens are stored encrypted. Passwords and tokens never come back through the interface or API.
    - **New server, new password:** if you change the server of your own account, enter the password again.

## Invoices that arrive by e-mail { #rechnungen-per-mail }

Many portals send the invoice as an attachment, some only after you switch that on. Then you need no recipe: a rule
in your mailbox sends the e-mail straight to your bookkeeping or receipt app.

!!! warning "Upload addresses often accept only known senders"

    In Outlook, a **forwarded** message appears to come from you, a **redirected** one from the original sender
    ([Microsoft](https://support.microsoft.com/en-us/outlook/mail/use-rules-to-automatically-forward-messages)).
    Pick the one whose sender your app accepts.

1. In the portal, switch on invoices by e-mail and check that the next one really has the file attached.
2. Look up the upload address of your app and which senders it accepts.
3. In your mailbox, create a rule for the portal's sender address that sends these e-mails there.
4. Check with the next invoice that it arrived in your app.

Abgeholt itself doesn't import e-mail, so these invoices don't show up in the app or under **Deliveries**. An e-mail
that only links to the portal doesn't count; there you need a [recipe](rezepte.md).

### Where to send them

| App | Upload by e-mail |
| --- | --- |
| sevDesk | `autobox@sevdesk.email`; sender must be your registered address ([sevDesk help](https://hilfe.sevdesk.de/de/articles/9453113-belege-erfassen)) |
| Lexware Office | Your own address under **Belegempfang** (version XL), up to 20 approved senders ([Lexware help](https://help.lexware.de/de-form/articles/617012-automatischen-belegempfang-per-e-mail-einrichten)); attach the file |
| DATEV Unternehmen online | Your own destination address per client (Bestand) and document type; only authorised senders; only PDF, TIF and TIFF ([DATEV help](https://apps.datev.de/knowledge/redirects/v1/hilfe/1007550)) |

??? note "Which sender arrives, and Gmail forwarding"

    - **Sender:** which one arrives depends on the mail program and the kind of rule.
    - **Other programs:** a rule called “forward” may keep the portal as sender, so check which address your app receives.
    - **Gmail** forwards only after you confirm with the message Google sends *to that address* ([Gmail help](https://support.google.com/mail/answer/10957)).
    - **No confirmation possible:** if you can't get that message out of your app, forward those invoices by hand.
