---
title: Where your data is stored and who can reach it
description: >-
  The data folder of Abgeholt, what the encryption key protects, how to reach the interface from another computer and
  which file permissions apply.
---

# Data and security

Abgeholt only listens on 127.0.0.1 and has no login of its own. It rejects requests from other websites (different
host or origin).

## The data folder { #datenordner }

Where the folder lies depends on how you run Abgeholt: see [Backup and moving](sicherung.md#datenordner). Inside it:

| File | Contents |
|---|---|
| `abgeholt.db` | SQLite: accounts, fetches, invoices, webhook destinations, deliveries, settings |
| `invoices/<recipe>/` | The documents: invoices as PDF or XML, other kinds as PDF or CSV |
| `secret.key` | Key that encrypts sessions, tokens, credentials and webhook headers (AES-256-GCM) in the database |
| `recipes/<id>/` | Your own recipes ([Developing recipes](rezepte-entwickeln.md#aus-der-app)) and the contract they import, `src/recipe/contract.ts` |
| `window/` | Browser profile of the app window (size, position) |

!!! warning "Back up the data folder as a whole"

    Without `secret.key` the stored logins are lost; the invoices are not. What happens then and how to restore:
    [Backup and moving](sicherung.md#secret-key).

## Use it from another computer { #anderer-rechner }

!!! warning "No proxy on the same computer"

    Don't put a proxy on the same computer in front of the interface: everyone who reaches the proxy would count as
    local.

To use the interface from another computer, forward the port:

```sh
ssh -L 4317:localhost:4317 you@server
```

Then open <http://localhost:4317>. `ABGEHOLT_HOST` only opens the REST API and MCP to other computers, with an
[API token](ki-assistenten.md#rest-mit-token); without one, Abgeholt answers the same computer only.

**In a container** with a published port, requests don't come from the container's loopback. The interface then only
works with the host network (`--network host`).

## File permissions { #berechtigungen }

On Linux and macOS, Abgeholt creates the data folder with `700`, so only your account can read it. At start it limits
`secret.key` to your user (`600`) and tightens its own folder if it is more open.

A folder you set with `ABGEHOLT_DATA`, or one reached through a link at the usual place, may be shared. Abgeholt leaves
it as it is; if other accounts have access, it prints the `chmod 700` command instead.
