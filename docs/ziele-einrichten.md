---
title: Set up Belegt, Haben, Lexware, sevDesk or DATEV
description: >-
  Connect Abgeholt to Belegt, Haben, Lexware Office, sevDesk, DATEV or any app with an upload: the fields to enter,
  the tokens you need and the placeholders.
---

# Set up destinations

Pick a ready-made template or describe your own upload under **Forwarding › Add destination**. Which documents go
there is set under [Forwarding](weitergabe.md#konten-je-ziel).

## From a template { #vorlagen }

1. **Choose** the template under **Add destination**.
2. **Enter** its few fields, usually the address and a token.
3. **Check where the documents go:** the dialog shows the finished address, or for e-mail the recipient and sender.
4. **Save.**

The result is an ordinary destination you can change freely. It only remembers its template (`template` in the
[API](api.md)); later changes to the template leave it as it is.

## To Belegt { #an-belegt }

**Add destination › Belegt** fills everything in; you enter the address and token. [Belegt](https://belegt.store/)
is the Speicherstadt document archive: audit-proof with retention under GoBD (German bookkeeping rules), text
recognition, search and auditor access.

In Belegt, create an API token with the “schreiben” (write) permission under **Quellen › Schnittstelle**.

| Setting | Value |
| --- | --- |
| URL | `https://<belegt>/api/dokumente` |
| Header | `Authorization: Bearer <Token>` |
| File field | `datei` |

Invoices arrive in Belegt's inbox as unchangeable originals; workflows sort them by tags, document type and
correspondent. Belegt stores the same file only once and responds `409`, which counts as delivered, so sending again is safe
([Belegt's REST API](https://belegt.store/api.html)).

## To Haben { #an-haben }

**Add destination › Haben** fills everything in; you enter the address and token. In Haben, create a token under
**Einstellungen › KI-Assistenten und API** with only the permission “Belege lesen und hochladen” (`belege:anlegen`).

| Setting | Value |
| --- | --- |
| URL | `https://<haben>/api/v1/belege` |
| Header | `Authorization: Bearer <Token>` |
| File field | `datei` |
| `externalSource` | `abgeholt` |
| `externalId` | `{{recipe}}:{{invoice_id}}` |
| `dateiname` | `{{recipe}} {{date}} {{invoice_id}}` |

Invoices land under **Belege** as “Zu prüfen” (to review); Haben reads e-invoices directly, PDFs with AI if you want.
It creates every file and reference only once, so sending again is safe. An extra parameter leads to `400`
([Haben's REST API](https://haben.app/api.html#belege)).

## To Lexware Office { #an-lexware-office }

**Add destination › Lexware Office** asks only for the API key; the address is fixed, the documented
[files endpoint](https://developers.lexware.io/docs/#files-endpoint).

1. Open [app.lexware.de/addons/public-api](https://app.lexware.de/addons/public-api).
2. Choose a key with individual permissions (“Schlüssel mit individuellen Berechtigungen”).
3. Tick only “Belegbilder hochladen” (upload voucher images); that is all the template needs.

Revoke the key there when you no longer need it.

| Setting | Value |
| --- | --- |
| URL | `https://api.lexware.io/v1/files` |
| Headers | `Authorization: Bearer <API key>`, `Accept: application/json` |
| File field | `file` |
| `type` | `voucher` |

The invoices appear under **Belege** as “Zu prüfen” (to review).

??? note "Limits of the Lexware endpoint and duplicates"

    - **Files:** at most 5 MB, only pdf, jpg, png and xml.
    - **Rate:** at most 2 requests per second; a `429` is retried later like every [temporary error](weitergabe.md#wiederholung).
    - **Sent once:** Abgeholt sends every invoice to a destination once. **Send existing** skips invoices that already have a delivery there; an arrived invoice can't be sent again.
    - **Same file twice,** for example from a second installation: Lexware recognizes its checksum, returns the existing file and voucher and discards the upload.
    - **Different content** becomes a new voucher ([upload a file](https://developers.lexware.io/docs/#files-endpoint-upload-a-file)).

## To sevDesk { #an-sevdesk }

sevDesk has no endpoint that takes a file and creates the receipt in one request, but it takes receipts by e-mail.
This is the recommended way; no code, no intermediate step.

!!! warning "The sender must be allowed, and check the draft"

    Your provider has to allow your sevDesk address as sender. Some replace it without an error, and sevDesk then
    won't accept the receipt. The same happens if you clear the sender when you edit the destination.

    “Delivered” means the mail server accepted the e-mail. Whether the draft arrived only shows in sevDesk.

1. Set up the [account for sending](per-e-mail.md).
2. Choose **Add destination › sevDesk** and enter the address you are registered with at sevDesk.
3. Abgeholt sends every invoice to `autobox@sevdesk.email` with that sender; sevDesk saves a draft receipt.

??? note "Which file formats sevDesk documents"

    The [sevDesk help](https://hilfe.sevdesk.de/de/articles/9453113-belege-erfassen) lists PDF, PNG and JPG for
    uploading by hand (section 2). Its section on e-mail (section 5) names no formats. Whether the Autobox accepts
    e-invoices as XML is not documented.

### If e-mail doesn't work: use n8n

A workflow outside Abgeholt makes sevDesk's two requests (`Voucher/Factory/uploadTempFile`, then
`Voucher/Factory/saveVoucher`). Any tool with a webhook will do, for example [n8n](https://n8n.io/).

The [ready-made workflow](assets/sevdesk-n8n.json) uploads the file and creates a draft receipt (status `50`) that you
complete in sevDesk; nothing is read from the invoice.

!!! warning "Untested, and uploads can happen twice"

    This example has not been tested against a real sevDesk account. If sevDesk rejects the receipt, Abgeholt tries
    again, so the file can be uploaded a second time.

1. In n8n, import the workflow (**Import from File** or paste).
2. Create two **Header Auth** credentials, both with the name `Authorization`: one for the webhook, one for sevDesk.
3. The webhook value is a long random value; the sevDesk value is your API token without `Bearer`.
4. Select the credentials in the three nodes, activate and copy the production URL of **Invoice from Abgeholt**.
5. In Abgeholt, add an **Other destination (webhook)** with that URL and header `Authorization: <webhook value>`.
6. Set the file field to `file` and add the parameter `date={{date}}`.

The tax rule `9` in **Create draft receipt** stands for deductible expenses; change it if your receipts need another.
Sources: [sevDesk API](https://api.sevdesk.de/#tag/Voucher/operation/voucherFactorySaveVoucher) (`saveVoucher`,
`uploadTempFile`, status `50` for a draft).

## To DATEV { #an-datev }

DATEV Unternehmen online takes receipts by e-mail through **DATEV Upload Mail** and needs a contract for DATEV
Unternehmen online. Each client (Bestand) needs at least one authorised sender.

!!! warning "The sender must be authorised, and DATEV may still reject the file"

    DATEV checks the technical sender address (`MAIL FROM`, the envelope) and rejects the e-mail with
    `550 5.7.1 Security policy violation: sender address not authorized` if it is not authorised. The sender must
    be a separate mailbox at your provider, not an alias. Abgeholt also uses the sender from the template as
    `MAIL FROM`; your provider must allow it and must not replace it. If you clear the sender when you edit the
    destination, Abgeholt sends from the default sender, and DATEV rejects the e-mail if that sender is not
    authorised.

    Abgeholt attaches the fetched file unchanged, one per e-mail, converts nothing and checks neither the format nor
    the 20 MB limit. An XRechnung as XML counts as an invoice and is sent, but DATEV rejects it.

    “Delivered” only means the mail server accepted the e-mail. DATEV reports rejected attachments by e-mail to the
    sender; in DATEV you can set this to “Nur bei Fehlern” (only on errors) or “Immer” (always).

1. Set up the [account for sending](per-e-mail.md).
2. In DATEV Belege online, open **Konfiguration › Upload Mail › Konfigurieren**. Each client needs at least one
   authorised sender; confirm it by confirmation e-mail and sign-in. Add more under **Berechtigte Absender › Absender
   hinzufügen**.
3. Get the destination address. DATEV creates one per client and document type: **Rechnungseingang** automatically,
   more under **Zieladressen für Belegtypen › Belegtyp hinzufügen**. Do not share it with third parties.
4. Choose **Add destination › DATEV Upload Mail** and enter the destination address and the authorised sender. All
   accounts are selected by default; choose only the accounts whose invoices belong to this client.
5. Add another destination for each further client or document type, with its own destination address.

??? note "Which file formats DATEV accepts"

    - **Files:** PDF (including ZUGFeRD), TIF and TIFF; 1 to 50 files per e-mail, at most 20 MB in total.
    - **Not:** XRechnung/XML, PNG, JPG and CSV.
    - **No protection:** no password protection, no PGP or S/MIME.
    - **Only the attachment** is processed.

Sources: [DATEV help, Doc. 1007550](https://apps.datev.de/knowledge/redirects/v1/hilfe/1007550),
[Doc. 1048780](https://apps.datev.de/knowledge/redirects/v1/hilfe/1048780),
[Doc. 1022975](https://apps.datev.de/knowledge/redirects/v1/hilfe/1022975).

## Other destination (webhook) { #ein-ziel-anlegen }

For any app with an upload interface, such as Paperless-ngx:

| Field | Meaning |
|---|---|
| URL | Where the POST goes; placeholders allowed (URL-encoded) |
| Headers | One per line, `Name: value`, for example the token. Stored encrypted |
| File field | Name of the form field with the file, for example `datei` or `file` |
| Parameters | More form fields, one per line, `name=value` |

### Rules for URL and headers

- **URL:** starts with `http://` or `https://`, without credentials (`user@`). A token belongs in a header.
- **Placeholders** go in the path or query, not the host: portal values must not decide where invoice and token go.
- **Header names:** ASCII letters, digits and characters such as `-`, no spaces. Abgeholt rejects others when saving.
- **New server:** if scheme, host or port of the URL change, enter the header values again.
- **API changes:** an empty header value keeps the stored one. For a new server it is rejected, and leaving out the headers drops them.
- **Older destinations** can still be edited; each check applies only once that URL or header changes. With an invalid header name, deliveries fail until you correct it.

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

Abgeholt rejects unknown or misspelled placeholders when saving, such as `{{Recipe}}` or `{{invoice-id}}`. Spaces
are allowed: `{{ recipe }}` is replaced, `{{ Recipe }}` is rejected.

??? note "What counts as a placeholder, and special characters in headers"

    - **Placeholder:** ASCII letters, digits, `_` and `-` in double braces. `{{Empfänger}}` or `{{$json.id}}` stay as they are.
    - **Older destinations** with a misspelled placeholder keep sending it literally until you change the value.
    - **Line breaks** and control characters except tabs become a space in headers (RFC 9110, section 5.5); spaces and tabs at both ends are dropped.
    - **Beyond Latin-1** (`€`, emoji): the whole header value is sent as UTF-8. Any other value is sent as Latin-1.
    - **Latin-1 readers** see such a value garbled, `März 10 €` as `MÃ¤rz 10 â¬`, and have to decode it as UTF-8.
