---
title: Sign in with Bitwarden or another source
description: >-
  Let Abgeholt fetch user name, password and TOTP from Bitwarden CLI or Agent Access only when it signs in, without
  storing your credentials.
---

# Credentials from a source

Instead of storing user name, password and TOTP secret on the account, Abgeholt can fetch the credentials from a
source whenever it has to sign in. A source is a template in the repository under `credential-sources/<name>/` with a
`source.json` and a `README.md`; the README describes the program, its setup and its environment.

## Choosing in the account

Under **Accounts › Edit** (or when adding an account), for a recipe with automatic sign-in:

1. **Credentials:** “From a source”.
2. **Template:** for example *Bitwarden CLI* or *Agent Access*.
3. **Reference:** domain or entry ID of the entry. A domain from the recipe is only a suggestion; what you confirm is stored.

Abgeholt stores only the template and the reference. The credentials appear neither in the database nor in logs, API
responses or error messages.

The program comes from the template only; the interface, REST API and MCP can't enter or change a command.

## What a template contains

`source.json` is plain JSON without code. Every template has these fields:

- `name`: display name in the interface.
- `description` (optional): text for the interface in German and English (`de`, `en`).
- `command`: the fixed program first, then its arguments:
    - The program is one of `aac`, `bw`, `op`, `keepassxc-cli` or `kennwort`.
    - `{{ref}}` appears exactly once as its own argument; there are no other placeholders.
- `fields`: JSON paths in the program's output for `username`, `password` and optionally `totp`.
- `success` (optional): JSON path of a field; Abgeholt uses the output only if its value is `true`.
- `timeoutMs` (optional): time limit in milliseconds, from 1000 to 300000, else 10 s.
    - *Agent Access* sets 135 s, because `aac connect` waits up to 120 s for your approval.
- `env` (optional): names of environment variables from Abgeholt's environment that the program receives in
  addition to its minimal environment.

## How a fetch works

1. Abgeholt first checks the saved session. Only if it no longer works does it start the program, in the step “Log in”.
2. It runs the fixed argument list with the reference: no shell, time and output limit, narrow environment.
3. It reads the JSON output, checks `success` and reads user name, password and TOTP from the configured paths.
4. It passes them only to the automatic sign-in. If the account signs in with a code, it reads
   only the user name, so the entry needs no password.

## Limits

- Credential sources are available only for browser recipes with automatic sign-in (`login`).
- The program must finish on its own and print JSON to standard output; interactive prompts do not work.
- **Valid reference:** letters, digits and `. _ : -`, not starting with `-`, at most 200 characters.
- **Failure:** an invalid reference, a failed or slow program or invalid output fails the step “Log in”.
- **Then:** the account needs signing in; the login window remains. Error messages contain neither output nor credentials.
- **Fixed in code:** allowed programs and the reference format; extending them is a code change, not a setting.
- **Templates:** each needs a valid `source.json` and a README; invalid ones are skipped with a message at startup.

## Included templates

- [Bitwarden CLI (`bw`)](https://github.com/Speicherstadt/abgeholt/blob/main/credential-sources/bw/README.md)
- [Agent Access (`aac`)](https://github.com/Speicherstadt/abgeholt/blob/main/credential-sources/agent-access/README.md)

Commands, setup and required environment variables are described in each template's README.
