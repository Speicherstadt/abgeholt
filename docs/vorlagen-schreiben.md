---
title: Write a destination template
description: >-
  Add a new destination to Abgeholt: the target.json format for webhooks and e-mail, the fields it can ask for and
  what the loader rejects.
---

# Write a destination template

A template is what **Add destination** offers for one app, such as Haben or sevDesk. It is a folder
`targets/<name>/` with `target.json` (plain JSON, no code) and a `README.md` (where to get the token, “Last checked”).

Abgeholt reads the folder at start, checks every file and skips a broken template with a message in the log.
`GET /api/v1/target-templates` lists them, for the interface and AI assistants.

## A webhook template

```json
{
  "name": "Haben",
  "kind": "webhook",
  "description": { "de": "Buchhaltung: legt die Rechnungen der ausgewählten Konten als Belege an. …", "en": "Bookkeeping: files the invoices of the selected accounts as receipts. …" },
  "fields": [
    { "name": "address", "type": "url", "label": { "de": "Adresse von Haben", "en": "Address of Haben" },
      "hint": { "de": "So, wie du Haben im Browser öffnest.", "en": "As you open Haben in the browser." },
      "example": "https://haben.example.de" },
    { "name": "token", "type": "secret", "label": { "de": "API-Token", "en": "API token" } }
  ],
  "webhook": {
    "url": "{{address}}/api/v1/belege",
    "headers": { "Authorization": "Bearer {{token}}" },
    "fileField": "datei",
    "params": { "externalSource": "abgeholt", "externalId": "{{recipe}}:{{invoice_id}}" }
  }
}
```

## An e-mail template

It looks like the [sevDesk one](https://github.com/Speicherstadt/abgeholt/blob/main/targets/sevdesk/target.json):

```json
{
  "name": "sevDesk",
  "kind": "email",
  "description": { "de": "…", "en": "…" },
  "fields": [
    { "name": "sender", "type": "email", "label": { "de": "…", "en": "…" } }
  ],
  "email": { "to": "autobox@sevdesk.email", "from": "{{sender}}" }
}
```

Without `subject` or `text`, the destination gets the suggestions of the e-mail dialog in the interface language.
Without `from`, it uses the default sender of the sending account, without one that account's address.

## The keys

| Key | Meaning |
|---|---|
| `kind` | `webhook` or `email` |
| `description`, `label`, `hint` | Texts in German and English, shown in the list and the dialog |
| `fields` | What the dialog asks; `type` is `url`, `email`, `secret` (hidden, stored encrypted) or `text` |
| `webhook` | URL, headers, file field and parameters like [another destination](ziele-einrichten.md#ein-ziel-anlegen) |
| `email` | `to`, optionally `subject`, `text` and `from`, like an [e-mail destination](per-e-mail.md) |

Abgeholt fills in the fields (`{{address}}`, `{{token}}`) once, when the destination is added. The invoice
[placeholders](ziele-einrichten.md#platzhalter) stay and are replaced per invoice.

## What the loader rejects

- **Names:** a field named like an invoice placeholder, or a placeholder that is neither field nor invoice placeholder.
- **Completeness:** a field missing from the webhook or e-mail, a text without a language, or an unknown key.
- **Webhook secrets:** a `secret` field anywhere but in a header.
- **Header names:** a name HTTP does not allow, for example with a space.
- **Webhook URL:** a URL (with `url` fields filled in) that breaks the [rules for URLs](ziele-einrichten.md#ein-ziel-anlegen).
- **E-mail addresses:** a `secret` field, or `to`/`from` with an invoice placeholder or no address (with `email` fields filled in).
- **E-mail length:** `subject` longer than 500 or `text` longer than 5000 characters.

## Limits and review

A template describes exactly one upload or e-mail per invoice, without scripts, follow-up requests or reading the
response. It never contains credentials.

In the review, its URL or recipient must follow from the fields or be the provider's documented one. Any token
belongs in a field of type `secret`.
