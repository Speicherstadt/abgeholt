---
title: "REST API: endpoints, errors and examples"
description: >-
  Use the REST API of Abgeholt to start fetches, list and export invoices, manage accounts and destinations.
  With OpenAPI 3.1 description.
---

# REST API

Everything the interface can do works through the REST API under `http://localhost:4317/api/v1`. The complete
description is OpenAPI 3.1 under `/api/v1/openapi.json`.

A first call: fetch all invoices of an account since the start of 2024, then query the state.

```sh
curl -s -X POST localhost:4317/api/v1/accounts/<id>/runs \
  -H 'Content-Type: application/json' -d '{"since":"2024-01-01"}'
curl -s localhost:4317/api/v1/runs/<run-id>
```

## Access and tokens { #zugriff }

- **Local without sign-in:** Abgeholt listens on 127.0.0.1 and rejects a foreign `Host` or `Origin`, so no website can call the API.
- **With an API token:** send `Authorization: Bearer <Token>`, also from another computer ([AI assistants and tokens](ki-assistenten.md)).
- **Token limits:** only its permissions apply ([REST with a token](ki-assistenten.md#rest-mit-token)).
- **Interface only:** `/settings/*` and every change to accounts, destinations or recipes work only without a token from the interface.
- **No secrets:** tokens, credentials and webhook headers appear only as names (`secretNames`, `headerNames`). Only
  the user name of stored credentials comes back as `loginUsername`, for the interface and never with a token.
- **Passwords** of mailbox and SMTP account appear only as `hasPassword`; Microsoft tokens never.

## Errors { #fehler }

Errors always look like `{ "error": { "code": "…", "message": "…" } }`, with a German message. Errors from a step of
Abgeholt, such as a missing account, carry more fields:

| Field | Meaning |
| --- | --- |
| `messageCode` | Stable English code, such as `webhook_url_protocol` or `mailbox_auth_refused` |
| `params` | Values inserted into the message |
| `detail` | Raw answer of another system, such as the mail server in the mailbox test |

The interface translates `messageCode` and shows `detail` unchanged after it; without a code it shows `message`. All
codes are in `src/server/service/error-codes.ts`.

??? note "Errors without messageCode"

    - **Input check:** `validation_failed` from the schema.
    - **Unknown path:** `not_found`.
    - **Broken body:** `invalid_json` (`400`: broken JSON, or an empty body sent as JSON).
    - **Wrong type:** `unsupported_media_type` (`415`): on an endpoint that takes a body, a `Content-Type` other than JSON, or none while a body is sent.
    - **Others:** `internal_error`, `unauthorized` and `forbidden`.

??? note "Errors stored on deliveries and accounts"

    A delivery has its German `lastError`, plus `lastErrorCode`, `lastErrorParams` (such as the HTTP `status`) and
    `lastErrorDetail`, for example the destination's raw answer. Otherwise, and for older failures, `null`.

    The login window of an account (`login`) has `message`, `messageCode`, `params` and `detail`, the raw message of an
    unexpected error.

## Endpoints

### Recipes

| Endpoint | What it does |
|---|---|
| `GET /recipes` | List recipes (with load errors), with `origin` `builtin` or `own` |
| `GET /recipes/{id}/source` | Source (`recipe.ts`) and README of a recipe |
| `DELETE /recipes/{id}` | Delete your own recipe; an overridden built-in one then applies again |
| `POST /recipes/{id}/test` | Test run, saves nothing ([details](#rezepttest)) |
| `GET /recipes/{id}/submission` | State of submitting: README, test run, personal data findings |
| `POST /recipes/{id}/submission` | Start submitting (`findingsReviewed`); responds with the code for github.com/login/device |

### Test runs { #rezepttest }

`POST /recipes/{id}/test` lists invoices and downloads up to two as samples; API recipes need `accountId`. It answers
with `outcome` (`passed`, `login_required`, `no_invoice`, `failed`) and `errors` as `{ step, message }`.

### Accounts and fetches

| Endpoint | What it does |
|---|---|
| `GET /accounts` | List accounts |
| `POST /accounts` | Add an account, optionally with [`startDate`](#startdatum) |
| `GET /accounts/{id}` | Read an account, with `startDate` and the state of the login window (`login`) |
| `PATCH /accounts/{id}` | Change an account (empty secrets stay unchanged; not the start date) |
| `DELETE /accounts/{id}` | Delete an account; invoices stay, open deliveries to destinations without `"all"` are [discarded](weitergabe.md#konten-je-ziel) |
| `POST /accounts/{id}/release` | Answer the [question after the first fetch](#erster-abruf): `{ "send": true }` or `false` |
| `POST /accounts/{id}/login` | Open the login window; the user signs in there themselves |
| `PUT /accounts/{id}/session` | Take over a session (Playwright `storageState`: `cookies`, `origins`) |
| `DELETE /accounts/{id}/session` | Forget the stored session (409 while a fetch runs or the login window is open) |
| `GET /credential-sources` | [Credential source](zugangsdaten-quellen.md) templates (`credential-sources/<id>/`) with name, description and README; never command or credentials |
| `POST /accounts/{id}/runs` | Start a fetch, optionally `{ "since": "YYYY-MM-DD" }`; runs in the background |
| `POST /runs/all` | Fetch all accounts one after another |
| `GET /overview` | What needs action: sign-in, code, [answer](#erster-abruf), errors, failed deliveries |
| `GET /runs` | List fetches, newest first |
| `GET /runs/{id}` | Read a fetch, with error report (recipe, version, step) |
| `POST /runs/{id}/answer` | Answer an open question of a fetch (code by SMS or e-mail) |

### Invoices and deliveries

| Endpoint | What it does |
|---|---|
| `GET /invoices` | List documents, newest first; optionally filtered by `documentKind` |
| `GET /invoices/{id}` | Read a document, with its `documentKind`, file `kind` (`pdf`, `xml` or `csv`) and the state of its deliveries |
| `GET /invoices/{id}/file` | The document's file (PDF, XML or CSV); `?download=1` as an attachment |
| `GET /deliveries` | List deliveries, with the last error (`lastError`, `lastErrorCode`, `lastErrorParams`, `lastErrorDetail`) |
| `POST /deliveries/{id}/retry` | Retry a delivery right away |

### Destinations

| Endpoint | What it does |
|---|---|
| `GET /webhooks` | List destinations with placeholders ([fields](#ziele-felder)) |
| `POST /webhooks` | Add a destination, webhook or e-mail ([fields](#ziele-felder)) |
| `PATCH /webhooks/{id}` | Change a destination; empty header values stay, the kind stays |
| `PUT /webhooks/{id}/accounts/{accountId}` | Tick or untick one account for a destination (`selected`, `discardOpen`) |
| `DELETE /webhooks/{id}` | Delete a destination |
| `GET /webhooks/{id}/send-existing` | How many documents of its accounts and kinds fetched so far `send-existing` would send (`count`) |
| `POST /webhooks/{id}/send-existing` | Send all documents of its accounts and kinds fetched so far to this destination |
| `GET /target-templates` | [Destination templates](ziele-einrichten.md): kind, fields and `webhook`/`email` block with `{{field}}`, never credentials |

??? note "Destination fields"

    <span id="ziele-felder"></span>

    - **`kind`:** `webhook` or `email`; an e-mail destination has `to`, `subject`, `text` and `from`, one e-mail per document.
    - **`template`:** ID of the [template](ziele-einrichten.md) it was filled from.
    - **`accounts`:** [which accounts](#konten-je-ziel), default `"all"`.
    - **`documentKinds`:** [which kinds](#arten-je-ziel), default `["invoice"]`.

**Careful:** `discardOpen: true` discards waiting and failed deliveries that a new choice drops.

### Access, mail and sending

| Endpoint | What it does |
|---|---|
| `GET /settings/access` | Access for MCP and REST: switch, tokens (without plain text), recent calls |
| `PUT /settings/access` | Switch access on or off |
| `POST /settings/access/tokens` | Create a token with permissions (`read`, `fetch`, `develop`); the plain text is only in this response |
| `DELETE /settings/access/tokens/{id}` | Revoke a token |
| `GET /settings/mail` | Mailbox for one-time codes without password, and provider templates ([Microsoft](#microsoft-felder)) |
| `PUT /settings/mail` | Save the mailbox; an empty password keeps the stored one ([Microsoft](#microsoft-felder)) |
| `DELETE /settings/mail` | Remove the mailbox |
| `POST /settings/mail/test` | Sign in to the mailbox and open the folder |
| `POST /settings/mail/microsoft` | Connect with Microsoft by device code ([fields](#microsoft-felder)) |
| `GET /settings/mail/microsoft` | State of connecting ([values](#microsoft-felder)) |
| `DELETE /settings/mail/microsoft` | Cancel connecting |
| `GET /settings/smtp` | Account for sending, without password ([Microsoft](#microsoft-felder)) |
| `PUT /settings/smtp` | Save the account for sending ([fields](#smtp-felder)) |
| `PATCH /settings/smtp` | Change only the default sender (`from`, empty removes it); the account stays, also one connected with Microsoft |
| `DELETE /settings/smtp` | Remove the account for sending |
| `POST /settings/smtp/microsoft` | Connect an own account for sending with Microsoft ([fields](#microsoft-felder)) |
| `GET /settings/smtp/microsoft` | State of connecting, like `GET /settings/mail/microsoft` |
| `DELETE /settings/smtp/microsoft` | Cancel connecting |
| `POST /settings/smtp/test` | Send a test e-mail to the account's own address |

??? note "Saving the sending account"

    <span id="smtp-felder"></span>

    - **`source: "mailbox"`:** user and password of the mailbox. `host` and `port` only without a provider template.
    - **New such server:** send the mailbox `password` again.
    - **`source: "own"`:** an empty password keeps the stored one.
    - **`from`:** default sender for e-mail destinations without their own; omitted or empty removes it.

??? note "Connecting with Microsoft"

    <span id="microsoft-felder"></span>

    - **Mailbox:** `user`, optionally `folder`, `clientId`, `tenant`; returns `userCode`, `verificationUri`, `expiresIn` (seconds).
    - **Sending account:** only `SMTP.Send`; `user`, optionally `clientId`, `tenant`, `from`. Without `from` the stored sender stays, empty removes it. Returns the same fields as for the mailbox.
    - **State:** `idle`, `pending`, `connected`, `declined`, `expired` or `failed` (`reason` `consent`, `client` or `null`, plus `messageCode` and `detail`).
    - **Connected account:** `data.microsoft` with `clientId`, `tenant`, `needsReconnect`; `microsoft.builtInClientId` says whether Abgeholt ships its own ID.
    - **Saving a Microsoft mailbox** (`outlook.office365.com`): no password, only after connecting; then only address and folder change.

### Settings

| Endpoint | What it does |
|---|---|
| `GET /settings/schedule` | Fetch automatically: on or off (`enabled`), `time`, last run (`lastRun`) |
| `PUT /settings/schedule` | Set up automatic fetching |
| `GET /settings/update` | Newer version, if released (`newer`), and whether Abgeholt asks for it (`enabled`) |
| `PUT /settings/update` | Switch the hint about new versions on or off |
| `GET /settings/window` | Open as window or tab (`open`), browser found, whether Abgeholt runs as an app (`local`) |
| `PUT /settings/window` | Set open as window (`app`) or tab (`browser`) |

## List and export invoices { #rechnungen }

`GET /invoices` lists the documents, newest first, paged with `limit` (at most 500) and `offset`. Filters are
optional and combine:

| Filter | Matches |
| --- | --- |
| `accountId`, `recipeId`, `documentKind` | Account, recipe, kind |
| `from`, `to` | Invoice date `YYYY-MM-DD`, both included |
| `q` | Part of number, title or account name |

`total` and `sums` (cents per currency) count every match, not only the page. `months` and `kinds` are those of all
invoices, for building a filter.

```sh
curl -s 'localhost:4317/api/v1/invoices?from=2025-01-01&to=2025-12-31'
```

`GET /invoices/export` takes the same filters and returns a ZIP with the files and a CSV list. `language=en` writes
English headings, commas and ISO dates instead of the German format.

A token needs **Read**. A browser request started by another website is refused, so a link there can't start a
download.

```sh
curl -sOJ 'localhost:4317/api/v1/invoices/export?from=2025-01-01&to=2025-12-31'
```

## Start date { #startdatum }

`startDate` (`YYYY-MM-DD`) is the first day from which an account fetches invoices. The interface sets it with
**Fetch invoices** when adding an account (“Only new from today” is today, “1 year” is 365 days ago); through the API
you pass it with `POST /accounts` and read it on the account. It can't be changed afterwards: `PATCH` rejects it.

- **Without `since`** (button, “Fetch all”, schedule, MCP): the first fetch starts at the start date, also after a failed attempt.
- **Later fetches** go back 31 days before the last successful one, never before the start date.
- **Explicit `since`** applies as given, even before the start date: that's how you fetch older invoices.
- **Gaps:** a `since` after the last successful fetch doesn't move that window; the next fetch still covers it.
- **Accounts without start date** (`null`, all from before this field) fetch one year back the first time.
- **Report date:** the recipe's invoice date counts (Amazon: order date). Late invoices dated earlier need an explicit `since`.
- **Fetches before this rule** count as they did then, so updating doesn't go back for older invoices.

```sh
curl -s -X POST localhost:4317/api/v1/accounts -H 'Content-Type: application/json' \
  -d '{"recipeId":"cloudflare","name":"Cloudflare","secrets":{"token":"…"},"startDate":"2026-12-01"}'
```

## First fetch of a new account { #erster-abruf }

A new account holds its documents back and asks before they go to the destinations
([rules](weitergabe.md#erster-abruf)). The account shows the open question as `heldInvoices`:

```json
"heldInvoices": { "count": 3, "targets": [{ "id": "…", "name": "Tax advisor" }] }
```

- **`count`:** held documents that would go to at least one enabled destination, by account and kind.
- **`targets`:** those enabled destinations. Without them, without held documents or once answered, `heldInvoices` is `null`.
- **Overview:** such an account counts in `accountsNeedingAttention` of `GET /overview`.

### Answer the question

`POST /accounts/{id}/release` takes `{ "send": true }` (**Send**) or `{ "send": false }` (**Don't send, only future
ones**). The response is `{ "queued": n, "targets": [{ "id": "…", "name": "…" }] }`, for `false` `0` and an empty list.

- **`queued`** counts the new deliveries.
- **`targets`** are the enabled destinations that get at least one held document at that moment, with ID and name only.

| Situation | Answer |
| --- | --- |
| Unknown account | `404` `not_found`, `account_not_found`; nothing sent |
| Already released | `409` `conflict`, `account_already_released`; nothing sent |
| `send: true`, no destination gets account and kind | `409` `release_no_target`; nothing sent, not released, so the question appears again |
| With a token | `403` |

With `send: false`, the account is released even without a destination.

```sh
curl -s -X POST localhost:4317/api/v1/accounts/<id>/release \
  -H 'Content-Type: application/json' -d '{"send":false}'
```

## Accounts per destination { #konten-je-ziel }

`accounts` on a destination is `"all"` or a list of account IDs
([rules](weitergabe.md#konten-je-ziel)). `"all"` includes future accounts and invoices whose account was deleted.

- **Empty list:** the destination gets nothing. A list stays a list even if it names every account.
- **`POST` and `PATCH`** take `accounts`; without it, `POST` means `"all"` and `PATCH` keeps the choice.
- **`PUT …/accounts/{accountId}`** with `{ "selected": true }` or `false` acts like a click on the tick.
- **One account:** unticking one from `"all"` keeps the others; ticking the last missing one turns the list into `"all"`.

!!! warning "`discardOpen` discards deliveries"

    A choice that drops waiting or failed deliveries answers `409` `conflict`, `target_discards_open_deliveries`, with
    `params.count` and `params.withoutAccount`; **nothing changes**. Repeat the request with `"discardOpen": true` to
    discard them; delivered ones stay. Between the `409` and the repeat, a fetch may add deliveries, which are then
    discarded too.

??? note "Errors for accounts"

    - **Invalid value:** `400` `validation_failed`. An unknown or duplicate ID also has `target_account_unknown` or `target_account_duplicate`, ID in `params.id`.
    - **Nothing is saved,** not even the other fields. An account deleted at the same moment counts as unknown.
    - **`PUT`:** unknown account `400`, unknown destination `404` (`not_found`).

```sh
curl -s -X PUT localhost:4317/api/v1/webhooks/<id>/accounts/<account-id> \
  -H 'Content-Type: application/json' -d '{"selected":false,"discardOpen":true}'
curl -s -X PATCH localhost:4317/api/v1/webhooks/<id> \
  -H 'Content-Type: application/json' -d '{"accounts":"all"}'
```

## Kinds per destination { #arten-je-ziel }

`documentKinds` is a list of kind IDs: `invoice` and the kinds recipes declare
([rules](weitergabe.md#arten-je-ziel)). An empty list means the destination gets nothing.

- **Default:** existing and new destinations without `documentKinds` get only `["invoice"]`.
- **`POST` and `PATCH`** take it; without it, `PATCH` keeps the choice.
- **Kind ID:** lowercase letter first, then lowercase letters, digits and `-`, at most 32 characters.
- **Format:** documents carry `documentKind`; their `kind` is the file format (`pdf`, `xml`, `csv`). CSV is served as `text/csv; charset=utf-8`.
- **Recipes:** `GET /recipes` lists each recipe's `documentKinds` with German and English labels.
- **Filter:** `GET /invoices?documentKind=payout`.

!!! warning "Removing a kind can discard deliveries"

    Removing a kind works like unticking an account. With open deliveries of that kind the answer is `409`
    `target_discards_open_deliveries` and **nothing changes**. Repeat with `"discardOpen": true` to discard them;
    delivered ones stay.

??? note "Errors for kinds"

    - **Invalid ID:** `400` `validation_failed`, `target_kind_invalid`; a duplicate gives `target_kind_duplicate`.
    - **Wrong type** or more than 100 entries fails the schema check without `messageCode`.
    - **Counts:** the `409` carries `params.count` and `params.withoutAccount`.
    - **One request:** `accounts` and `documentKinds` are checked together.

```sh
curl -s -X PATCH localhost:4317/api/v1/webhooks/<id> \
  -H 'Content-Type: application/json' \
  -d '{"documentKinds":["invoice","payout"],"discardOpen":true}'
curl -s localhost:4317/api/v1/invoices?documentKind=payout
```
