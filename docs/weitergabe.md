---
description: Forward invoices via file webhook – to the document archive Belegt, the bookkeeping app Haben or any app with an upload, with placeholders and retries.
---

# Forwarding to Belegt and Haben

For every new invoice, Abgeholt sends the file to every enabled destination: a `multipart/form-data` POST.
For the two Speicherstadt apps there are ready-made templates, [Belegt](#an-belegt) as a document archive and
[Haben](#an-haben) for bookkeeping; any other app with an upload interface, such as Paperless-ngx, can be supplied
the same way via **Other destination**.

![Forwarding in Abgeholt: destination Haben and the deliveries with state and last response](assets/screenshots/weitergabe-hell.png#only-light)
![Forwarding in Abgeholt, dark theme](assets/screenshots/weitergabe-dunkel.png#only-dark)

## Adding a destination { #ein-ziel-anlegen }

Under **Forwarding › Other destination**:

| Field | Meaning |
|---|---|
| URL | Where the POST goes; placeholders allowed (they are URL-encoded) |
| Headers | One header per line, `Name: value`, for example the token. Stored encrypted |
| File field | Name of the form field with the file, for example `datei` or `file` |
| Parameters | More form fields, one field per line, `name=value` |

**Send existing** sends all invoices fetched so far to a new destination.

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
