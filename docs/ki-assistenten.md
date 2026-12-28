---
title: Fetch invoices with AI assistants over MCP
description: >-
  Connect Claude Code, Claude Desktop or another assistant to Abgeholt via MCP and give each token only the
  permissions it needs.
---

# AI assistants and API tokens

Abgeholt has an MCP server, like [Haben](https://haben.app/). With it, an AI assistant like Claude Code asks about
your invoices or starts fetches: “Fetch all new invoices”, “What did Google charge this year?”,
“Why did the Amazon fetch fail?”.

## Setting up { #einrichten }

!!! warning "Develop recipes: only for your own agent"

    A recipe is code that runs with Abgeholt's permissions. That's why this permission is never preselected.

1. In Abgeholt, switch on access under **Settings › AI and API**.
2. **Create token**, give it a name (for example “Claude Code”) and choose the permissions:
    - **Read:** view accounts, invoices and deliveries, download invoices.
    - **Fetch:** start fetches, enter a code you were given, resend deliveries.
    - **Develop recipes:** write and test your own recipes, open portals in a window ([how](rezepte-entwickeln.md#aus-der-app)).
3. The token appears **only once**. The dialog also shows the command for Claude Code:

```sh
claude mcp add --transport http abgeholt http://localhost:4317/api/mcp --header "Authorization: Bearer abg_…"
```

Then restart Claude Code; `/mcp` shows the Abgeholt tools.

Other clients connect via Streamable HTTP to `http://localhost:4317/api/mcp` and send the header
`Authorization: Bearer <Token>`.

## Tools { #werkzeuge }

Descriptions and hints of the tools are in English. Some errors from Abgeholt itself, such as an unknown recipe, are
still German. Step names and error messages from a recipe stay in the recipe's language, for example German for
`amazon-de`.

| Tool | Permission | What it does |
|---|---|---|
| `overview` | Read | Accounts, last fetch and what needs action, total and newest documents, failed deliveries |
| `accounts` | Read | All accounts with sign-in, last fetch, errors with the recipe's step and `heldInvoices` |
| `invoices` | Read | Documents by account, kind, period and text, each with `documentKind`; sum in euros, file link |
| `deliveries` | Read | Forwarding to the destinations, failed and waiting ones first |
| `fetch` | Fetch | Fetch all accounts or one account, in the background |
| `enter_code` | Fetch | Enter a code for a waiting fetch, only one you have just given |
| `resend` | Fetch | Resend a delivery right away |
| `recipe_guide` | Develop | Procedure, rules and contract (`contract.ts`) for a recipe, plus the existing recipes |
| `recipe_read` | Develop | Source and README of your own or a built-in recipe |
| `recipe_save` | Develop | Save your own recipe in the data folder and load it right away |
| `recipe_test` | Develop | Test run: list invoices, download up to two as samples, save nothing |
| `portal_open` | Develop | Open a portal in a visible window; you sign in yourself |
| `portal_page`, `portal_network`, `portal_response` | Develop | Read the page, requests and responses in the window |
| `portal_close` | Develop | Save the session, close the window |

**First-fetch question:** `heldInvoices` is the open [question after the first fetch](weitergabe.md#erster-abruf) with
the number of held documents and the enabled destinations. Only you can answer it, under **Accounts**. `overview` names it only
when no code, sign-in or error is due.

Signing in to the portal, captchas and passkeys stay with you: for those, the assistant refers you to Abgeholt.

## REST with a token { #rest-mit-token }

The same tokens work for the [REST API](api.md), also from another computer if Abgeholt is reachable there
(`ABGEHOLT_HOST`). Send `Authorization: Bearer <Token>`.

| Permission | In the API | Allows |
| --- | --- | --- |
| Read | `read` | Every `GET` request except the settings |
| Fetch | `fetch` | `POST /accounts/{id}/runs`, `/runs/all`, `/runs/{id}/answer`, `/deliveries/{id}/retry` |
| Develop recipes | `develop` | Only via MCP |

A token never changes accounts, destinations or the access itself.

## Security { #sicherheit }

- **Off means off:** As long as access is switched off, no token works.
- **Only the fingerprint:** Abgeholt stores a token only as SHA-256, encrypted in the data folder.
- **Revoking** takes effect immediately.
- **Log:** The last 50 calls are listed under Settings, with token, tool or path, and result.
- **Limit:** at most 120 MCP messages per token per minute.
- **No browser access:** Requests to `/api/mcp` with an `Origin` header are rejected (403, protection against DNS rebinding).
- **Developing recipes means running code:** your own recipe runs without a sandbox with Abgeholt's permissions.
- **Visible and removable:** every own recipe is listed under “Own” with source and delete. Deleting and submitting never work with a token.
