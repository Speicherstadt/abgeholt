---
description: Forward invoices via file webhook or e-mail – to the document archive Belegt, the bookkeeping app Haben, any app with an upload or any e-mail address, with placeholders and retries.
---

# Forwarding to Belegt and Haben

For every new invoice, Abgeholt sends the file to every enabled destination: a `multipart/form-data` POST, or an
[e-mail](#per-e-mail) with the file attached. For the two Speicherstadt apps there are ready-made templates,
[Belegt](#an-belegt) as a document archive and [Haben](#an-haben) for bookkeeping; any other app with an upload
interface, such as Paperless-ngx, can be supplied the same way via **Add webhook**.

![Forwarding in Abgeholt: destination Haben and the deliveries with state and last response](assets/screenshots/weitergabe-hell.png#only-light)
![Forwarding in Abgeholt, dark theme](assets/screenshots/weitergabe-dunkel.png#only-dark)

## Adding a destination { #ein-ziel-anlegen }

Under **Forwarding › Add webhook**:

| Field | Meaning |
|---|---|
| URL | Where the POST goes; placeholders allowed (they are URL-encoded) |
| Headers | One header per line, `Name: value`, for example the token. Stored encrypted |
| File field | Name of the form field with the file, for example `datei` or `file` |
| Parameters | More form fields, one field per line, `name=value` |

**Send existing** sends all invoices fetched so far to a new destination. For an e-mail destination it first asks
with the number of e-mails.

## By e-mail { #per-e-mail }

Under **Forwarding › Add e-mail target** Abgeholt sends every invoice as its own e-mail to one address, the file attached:

| Field | Meaning |
|---|---|
| Recipient | One e-mail address |
| Subject, Text | With [placeholders](#platzhalter) |
| Different sender | Optional; empty means the address of the account for sending |

The account for sending is set once under **Settings › Forwarding › Sending by e-mail** and applies to all e-mail
destinations: either the same account as the [mailbox for one-time codes](anmelden.md#codes-wahrend-eines-abrufs) (user and password are read
from there, so a new password is entered only once; the SMTP server follows the provider template of the mailbox,
and only a mailbox without a template needs its own server for sending) or an own
SMTP account. The server entered for a mailbox without a template applies only while the mailbox stays on the same
IMAP server: if the mailbox moves to another server, Abgeholt sends nothing until you enter the server for sending
again; a new user or password on the same IMAP server changes nothing. Port 465 uses TLS from the start, every other
port requires STARTTLS. **Send test e-mail** sends a message to the account's own address. User and password are
stored encrypted like the mailbox and never come back through the interface or the API.

Many providers reject a sender other than the account's address or rewrite it (Gmail, for example). Enter a
different sender only if your provider allows it for your account.

Example: some accounting apps take receipts by e-mail at a personal address and only accept messages from a sender you
registered there; the sevDesk Autobox works this way. Use that address as the recipient and, if it differs from your
account, the registered address as the different sender.

## Placeholders { #platzhalter }

| Placeholder | Value |
|---|---|
| `{{recipe}}` | Recipe ID, e.g. `amazon-de` |
| `{{recipe_name}}` | Name of the recipe, e.g. `Amazon.de` |
| `{{account}}` | Name of the account |
| `{{invoice_id}}` | ID of the invoice at the portal |
| `{{date}}` | Invoice date, `YYYY-MM-DD` |
| `{{title}}` | Title of the invoice (empty if the portal gives none) |
| `{{filename}}` | File name with extension |

Abgeholt rejects unknown placeholders when saving.

## Retries { #wiederholung }

| Response of the destination | Result |
|---|---|
| 2xx | delivered |
| 409 | delivered: the destination already has the file (this is how Belegt and Haben report the same file) |
| 5xx, 408, 425, 429, no connection | new attempt after 1 min, 5 min, 30 min, 2 h, 6 h, 24 h; then failed |
| other 4xx (for example 401: token expired) | failed, with no further attempt |

For e-mail destinations the SMTP response decides (RFC 5321): `250` is delivered, a temporary error (`4xx`, no
connection, no account for sending yet) is retried on the same schedule, a permanent one (`5xx`, for example `550`
unknown recipient or `535` wrong password) fails right away. The response shows only the code and the server's text.

Under **Deliveries** every delivery is listed with the last response; **Send now** retries a waiting or failed one
right away.

## To Belegt { #an-belegt }

**Forwarding › Connect Belegt** fills everything in; you only enter the address and token. [Belegt](https://belegt.store/)
is the Speicherstadt document archive: audit-proof with retention periods under GoBD (German bookkeeping rules), text
recognition, search and auditor access. In Belegt, create an API token with the “schreiben” (write) permission under
**Quellen › Schnittstelle** for this.

| Setting | Value |
| --- | --- |
| URL | `https://<belegt>/api/dokumente` |
| Header | `Authorization: Bearer <Token>` |
| File field | `datei` |

The invoices arrive in Belegt's inbox, as originals and unchangeable; workflows sort them by tags, document type and
correspondent. Belegt stores the same file only once and responds with `409`, which counts as delivered here;
sending again is safe (see [Belegt's REST API](https://belegt.store/api.html)).

## To Haben { #an-haben }

**Forwarding › Connect Haben** fills everything in; you only enter the address and token. In Haben, create a token
under **Einstellungen › KI-Assistenten und API** with only the “Belege anlegen” permission (`belege:anlegen`) for
this.

| Setting | Value |
| --- | --- |
| URL | `https://<haben>/api/v1/belege` |
| Header | `Authorization: Bearer <Token>` |
| File field | `datei` |
| `externalSource` | `abgeholt` |
| `externalId` | `{{recipe}}:{{invoice_id}}` |
| `dateiname` | `{{recipe}} {{date}} {{invoice_id}}` |

The invoices land in Haben under **Belege** as “Zu prüfen” (to review); Haben reads e-invoices directly, PDFs with
AI if you want. Haben creates every file and every reference only once – sending again is safe. Haben only accepts
these fields; an extra parameter leads to `400` (see [Haben's REST API](https://haben.app/api.html#belege)).
