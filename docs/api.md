---
description: The REST API of Abgeholt under /api/v1 – recipes (including your own), accounts, sign-in, fetches, invoices, webhooks, deliveries, settings and API tokens, with an OpenAPI description.
---

# REST API

Everything the interface can do works through the REST API under `http://localhost:4317/api/v1`. Abgeholt provides
the complete description as OpenAPI 3.1 under `/api/v1/openapi.json`.

- **Local without sign-in:** Abgeholt listens on 127.0.0.1 and rejects requests with a foreign `Host` or `Origin`,
  so that no website in the browser can call the API.
- **With an API token:** programs and AI assistants sign in with `Authorization: Bearer <Token>`, also from
  another computer; what a token may do is described under [AI assistants and API tokens](ki-assistenten.md).
- **The API never hands out secrets:** tokens, credentials and webhook headers only as names
  (`secretNames`, `headerNames`), passwords of mailbox and SMTP account only as `hasPassword`.
- **With a token**, only the token's permissions apply ([REST with a token](ki-assistenten.md#rest-mit-token));
  `/settings/*` and everything that changes accounts, destinations or recipes only without a token from the interface.
- **Errors** always have the form `{ "error": { "code": "…", "message": "…" } }`, with a German message.

| Endpoint | |
|---|---|
| `GET /recipes` | List recipes (with load errors), with `origin` `builtin` or `own` |
| `GET /recipes/{id}/source` | Source (`recipe.ts`) and README of a recipe |
| `DELETE /recipes/{id}` | Delete your own recipe; an overridden built-in one then applies again |
| `POST /recipes/{id}/test` | Test run: list and download up to two as samples, save nothing; for API recipes with `accountId`. Answers with `outcome` (`passed`, `login_required`, `no_invoice`, `failed`) and `errors` as `{ step, message }` |
| `GET /recipes/{id}/submission` | Submitting as a pull request: README, test run, personal data findings, state |
| `POST /recipes/{id}/submission` | Start submitting (`findingsReviewed`); responds with the code for github.com/login/device |
| `GET /accounts` | List accounts |
| `POST /accounts` | Add an account |
| `GET /accounts/{id}` | Read an account |
| `PATCH /accounts/{id}` | Change an account (empty secrets stay unchanged) |
| `DELETE /accounts/{id}` | Delete an account (fetched invoices stay) |
| `POST /accounts/{id}/login` | Open the login window; the user signs in there themselves |
| `PUT /accounts/{id}/session` | Take over a session (Playwright `storageState`: `cookies`, `origins`) |
| `DELETE /accounts/{id}/session` | Forget the stored session |
| `POST /accounts/{id}/runs` | Start a fetch, optionally `{ "since": "YYYY-MM-DD" }`; runs in the background |
| `POST /runs/all` | Fetch all accounts one after another |
| `GET /overview` | What needs action: accounts needing sign-in, a code or with errors, failed deliveries |
| `GET /runs` | List fetches, newest first |
| `GET /runs/{id}` | Read a fetch, with error report (recipe, version, step) |
| `POST /runs/{id}/answer` | Answer an open question of a fetch (code by SMS or e-mail) |
| `GET /invoices` | List invoices, newest first |
| `GET /invoices/{id}` | Read an invoice, with the state of its deliveries |
| `GET /invoices/{id}/file` | The invoice's file (PDF or XML); `?download=1` as an attachment |
| `GET /webhooks` | List destinations (`kind`: `webhook` or `email`), with placeholders |
| `POST /webhooks` | Add a destination: a webhook, or with `kind: "email"` one e-mail per invoice (`to`, `subject`, `text`, `from`) |
| `PATCH /webhooks/{id}` | Change a destination (empty header values stay unchanged; the kind stays) |
| `DELETE /webhooks/{id}` | Delete a destination |
| `GET /webhooks/{id}/send-existing` | How many invoices fetched so far `send-existing` would send (`count`) |
| `POST /webhooks/{id}/send-existing` | Send all invoices fetched so far to this destination |
| `GET /deliveries` | List deliveries |
| `POST /deliveries/{id}/retry` | Retry a delivery right away |
| `GET /settings/access` | Access for MCP and REST: switch, tokens (without plain text), recent calls |
| `PUT /settings/access` | Switch access on or off |
| `POST /settings/access/tokens` | Create a token with permissions (`read`, `fetch`, `develop`); the plain text is only in this response |
| `DELETE /settings/access/tokens/{id}` | Revoke a token |
| `GET /settings/mail` | Mailbox for one-time codes (without password) and templates for known providers |
| `PUT /settings/mail` | Save the mailbox (an empty password keeps the stored one) |
| `DELETE /settings/mail` | Remove the mailbox |
| `POST /settings/mail/test` | Sign in to the mailbox and open the folder |
| `GET /settings/smtp` | Account for sending e-mail destinations (without password) |
| `PUT /settings/smtp` | Save it: `source` `mailbox` (user and password of the mailbox; `host` and `port` only if the mailbox uses no provider template) or `own` (an empty password keeps the stored one) |
| `DELETE /settings/smtp` | Remove the account for sending |
| `POST /settings/smtp/test` | Send a test e-mail to the account's own address |
| `GET /settings/schedule` | Fetch automatically: on or off (`enabled`), `time`, last run (`lastRun`) |
| `PUT /settings/schedule` | Set up automatic fetching |
| `GET /settings/window` | Open as window or tab (`open`), browser found, whether Abgeholt runs as an app (`local`) |
| `PUT /settings/window` | Set open as window (`app`) or tab (`browser`) |

Example: fetch all invoices of an account since the start of 2024 and query the state.

```sh
curl -s -X POST localhost:4317/api/v1/accounts/<id>/runs \
  -H 'Content-Type: application/json' -d '{"since":"2024-01-01"}'
curl -s localhost:4317/api/v1/runs/<run-id>
```
