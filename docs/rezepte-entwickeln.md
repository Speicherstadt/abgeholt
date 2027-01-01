---
title: Build a recipe with your AI agent
description: >-
  Add your own portal to Abgeholt: let your agent build the recipe from the app, work in the repository, or write it
  by hand with the contract and rules.
---

# Developing recipes

**An AI agent writes recipes, a program runs them.** The agent explores the portal once, writes down the path as
code and tests it in the app. After that the recipe runs without AI, the same every month.

## Check e-mail first { #mailweg }

Does the portal send the invoice by e-mail as an attachment, perhaps after switching on a setting? Then you need no
recipe: [a mailbox rule forwards it](per-e-mail.md#rechnungen-per-mail). An e-mail with only a link to the portal
doesn't count.

The order is: e-mail, then API, then browser. A recipe you build anyway says in its README that the invoice also comes
by e-mail and where to switch it on.

## Two types { #zwei-arten }

| Type | When | How | Example |
| --- | --- | --- | --- |
| **API recipe** (`defineApiRecipe`) | The portal has an API that delivers invoices as PDF | `ctx.fetch` with a token the user stores on the account. Always preferred | [`recipes/global/cloudflare/`](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/global/cloudflare) |
| **Browser recipe** (`defineBrowserRecipe`) | No API | Playwright in the portal: `isLoggedIn`, `loginUrl`, optionally `login` | [`recipes/global/github/`](https://github.com/Speicherstadt/abgeholt/tree/main/recipes/global/github) |

## From the app { #aus-der-app }

Without the repo and without a development setup, with the app from the release ([Quick start](schnellstart.md)):
under **Recipes › Create recipe**. For browser recipes, the window needs an installed Chrome, Edge, Brave or
Chromium (not as a Flatpak or Snap), just like the fetches.

!!! warning "A recipe is code"
    Your own recipe runs with Abgeholt's permissions; there is no sandbox. Only use recipes that you or your own
    agent wrote. Other people's recipes only reach you as a built-in recipe after review and a release.

1. **Connect the agent:** in **Settings › AI and API**, switch on **Allow access with API tokens** and create one with **Develop recipes** ([setup](ki-assistenten.md#einrichten)).
2. **Give it the task:** copy it from the dialog. The agent reads the contract and the rules with `recipe_guide`.
3. **Sign in yourself:** the agent opens the portal in a window (`portal_open`). You handle captchas and confirmations; it waits, then reads page and network.
4. **Test:** it saves with `recipe_save` and runs `recipe_test` until an invoice arrives as a PDF.
5. **Use it:** the recipe appears in the catalog under **Own**. Add an account and sign in with **Sign in** (API recipes: enter the token); then it fetches like any other.

For an API recipe, the agent tests with an account where you entered the token.

- **Load errors:** `recipe_save` names the error, for syntax errors with line and column, and keeps the previous version (none for a new recipe).
- **Lint:** an agent with a shell checks and formats the recipe with Biome before saving, otherwise the pull request fails:
  `npx @biomejs/biome@2 check --write --error-on-warnings --indent-style=space --line-width=100 recipe.ts`.

### Share your recipe { #einreichen }

In the recipe's details, choose **Test and submit for everyone**. Abgeholt checks first:

- a README is present,
- the current version has a passed test run,
- the recipe holds no personal data (invoice numbers, IBAN, e-mail addresses, long digit sequences).

You see and confirm any findings. Then you sign in to GitHub with a code; Abgeholt creates a fork, commits `recipe.ts`
and `README.md` and opens the pull request “Rezept: Name” (repair: “Rezept Name: Reparatur”).

The token is discarded afterwards. Submitting only works in the interface, never via MCP or a token.

```mermaid
sequenceDiagram
  actor Du as You
  participant Agent as Your agent
  participant App as Abgeholt
  participant Portal
  Du->>Agent: “Build a recipe for stadtwerke-xy.de”
  Agent->>App: portal_open
  App->>Portal: visible window on your computer
  Du->>Portal: sign in, captcha, second factor
  Agent->>App: portal_page, portal_network
  Agent->>App: recipe_save
  loop until an invoice arrives as a PDF
    Agent->>App: recipe_test
    App-->>Agent: invoices, samples, errors with step
  end
  App-->>Du: recipe under “Own”, add account
```

Your own recipes are in the data folder under `recipes/<id>/`:

- **Imports:** only the contract (`../../src/recipe/contract.ts`, put there by Abgeholt) and types from `playwright`.
- **Submitting** puts it into the right folder (`stadtwerke-ulm-de` into `recipes/de/stadtwerke-ulm/`), import one level deeper.
- **Override:** the same ID as a built-in recipe replaces it, for example for a repair.
- **Delete** only in the interface, under **Own**; then the built-in one applies again.

## With an agent { #mit-einem-agenten }

The repo has two skills under `.agents/skills/` (for Claude Code also under `.claude/skills/`):

| Skill | Purpose |
|---|---|
| [`browser-profile`](https://github.com/Speicherstadt/abgeholt/blob/main/.agents/skills/browser-profile/SKILL.md) | Starts a **developer browser profile** (Brave, Chrome, Chromium, Edge, Vivaldi; native, Flatpak or macOS; port 9223) for the Playwright MCP from `.mcp.json`; you sign in there |
| [`recipe-author`](https://github.com/Speicherstadt/abgeholt/blob/main/.agents/skills/recipe-author/SKILL.md) | Writes a new recipe or repairs a broken one |

**A new recipe**, using netcup as an example:

1. `bun run browser` starts the developer profile. Sign in to netcup there.
2. Tell your agent: “Write a recipe for netcup.”
3. It checks [e-mail](#mailweg), then an API, and otherwise explores the portal in the profile. It looks at the login page in an empty browser and never sees your credentials.
4. It writes `recipes/global/netcup/recipe.ts` and a README, adds an account and takes over your session
   (`bun scripts/session-from-profile.ts <Konto-ID> netcup.de`). Then it fetches and checks the PDFs.
5. Pull request “Rezept: netcup”.

**Repairing a broken recipe:** Give the agent the fetch's error report (log in the app or
`GET /api/v1/runs/{id}`), for example “amazon-de 1.0.0, Schritt ‚Bestellungen lesen‘: …”. It replays the path,
fixes the recipe, bumps the version and tests.

## By hand { #von-hand }

In the repo as `recipes/de/beispiel/recipe.ts` (a recipe for every country under `recipes/global/<name>/`):

```ts
import { defineBrowserRecipe } from "../../../src/recipe/contract.ts";

export default defineBrowserRecipe({
  id: "beispiel-de", // from the folder: recipes/de/beispiel/
  name: "Beispiel.de",
  version: "1.0.0", // bump with every repair
  loginUrl: "https://www.beispiel.de/login",

  async isLoggedIn({ page }) {
    await page.goto("https://www.beispiel.de/konto/rechnungen");
    return !page.url().includes("/login");
  },

  async listInvoices({ page, step }) {
    await step("Rechnungsliste öffnen", () =>
      page.goto("https://www.beispiel.de/konto/rechnungen"),
    );
    return step("Rechnungen lesen", async () => [
      // { id, date: "YYYY-MM-DD", total: cents, title, data: { … for download } }
    ]);
  },

  async download({ step, fetchFile }, invoice) {
    const { url } = invoice.data as { url: string };
    const file = await step("PDF herunterladen", () => fetchFile(url));
    return { bytes: file.bytes };
  },
});
```

A recipe's context (`ctx`) offers:

| | |
|---|---|
| `step(name, fn)` | Named step; an error in it names recipe, version and step |
| `log(text)` | Line in the fetch's log (without personal data) |
| `signal` | `AbortSignal`; when it aborts is described in `src/recipe/contract.ts` |
| `secrets` | Secrets of the account (API recipes, for example `token`) |
| `fetch` | API recipes only |
| `page`, `context` | Browser recipes only: own tab and context with the account's session |
| `fetchFile(url)` | Loads a URL with the session: `{ status, contentType, bytes }` |
| `download(trigger, { timeoutMs? })` | Triggers a browser download and returns the file (`timeoutMs`: 30 s, at most 5 min) |
| `totp()`, `hasTotp` | TOTP code from the stored secret (for `login`) |
| `mail.code({ from, subject?, pattern?, label })` | Code from the mailbox, else asks like `ask.code`. Call only once the portal sent the mail |
| `ask.code(label)` | Asks the user in the app for a code, for example by SMS |

### Sign-in methods { #anmeldewege }

A browser recipe lists every sign-in method the portal offers in `loginMethods`, in the order the account form should
show them:

```ts
loginMethods: { password: "auto", "email-code": "auto", google: "window", passkey: "window" },

async login({ step, mail }, { method, username, password }) {
  if (method === "email-code") {
    // request the code, then mail.code({ from, label })
  }
},
```

- `auto`: `login` can sign in this way. Possible for `password` (with or without TOTP), `email-code` and `sms-code`.
- `window`: the portal offers it, but it only works in the sign-in window. Always so for `google`, `apple`, `microsoft`
  and `passkey`, because Abgeholt does not operate accounts at other services.

The user chooses a method on the account, and `login` receives it as `credentials.method`. With a code method,
`password` is empty and there is no TOTP. If the chosen method fails, throw an error instead of trying another one.
Without `loginMethods`, a recipe with `login` counts as `{ password: "auto" }`; one without `login` uses the sign-in
window only.

### Session expired mid-fetch

Throw `new LoginRequiredError("…")` from the contract in `listInvoices` or `download`, directly or in a `step`. A
browser recipe then ends with “sign-in required” instead of “failed”, with message and step in the error report.

Nothing more is loaded; earlier invoices stay saved. The session of this fetch isn't saved, the stored one stays. An
API recipe has no login window: there it is an ordinary error.

Testing: `bun run start`, add an account, fetch, look at every step in the log. Then `bun run check` and a pull
request.

## Documents other than invoices { #dokumentenarten }

A recipe can fetch more than invoices, for example payout statements. It declares the additional kinds in its
metadata and names one on each document; without `documentKind`, a document is an invoice (`invoice`):

```ts
export default defineApiRecipe({
  // …
  documentKinds: [{ id: "payout", label: { de: "Auszahlung", en: "Payout" } }],
  async listInvoices() {
    return [
      { id: "INV-1", date: "2026-11-01" }, // invoice
      { id: "PAYOUT-1-PDF", date: "2026-11-02", documentKind: "payout" },
      { id: "PAYOUT-1-CSV", date: "2026-11-02", documentKind: "payout" },
    ];
  },
  // …
});
```

Destinations receive only invoices by default; you tick kinds [per destination](weitergabe.md#arten-je-ziel).

### Kinds and files

- **Kind ID:** lowercase letter first, then lowercase letters, digits and `-`, at most 32 characters.
- **Declaring:** `invoice` always exists and isn't declared. Every kind needs a German and an English label. An undeclared kind fails the fetch.
- **One document, one file:** an `InvoiceRef` becomes one download. PDF and CSV of the same payout are separate documents with their own IDs, each fetched once.

| Document | Accepted files |
| --- | --- |
| Invoice | PDF or e-invoice XML; CSV fails the file check |
| Other kinds | PDF or CSV; XML fails the file check |

??? note "Which XML and CSV pass the file check"

    - **XML root:** `Invoice` or `CreditNote` (UBL), `CrossIndustryInvoice` (CII), `CrossIndustryDocument` (ZUGFeRD 1).
    - **Also:** `FatturaElettronica`, `FatturaElettronicaSemplificata` or `Facturae`.
    - **Anything else,** such as an error page, fails the check, and the next run fetches the document again.
    - **CSV:** a `filename` ending in `.csv` (set it in `download`), valid UTF-8 without NUL bytes, not empty, not starting with `<`.

## Rules { #regeln }

- **No AI** at runtime.
- **One file:** `recipe.ts` imports only the contract and types from `playwright`; at most 800 lines, a function at most 80.
- **Read only:** never order, cancel or confirm anything.
- **No captchas:** that's what the login window is for.
- **Headless blocked?** Set `headless: false`; the recipe's fetches then run in a window and need a screen.
- **No personal data** in the repo: no customer or invoice numbers, names or recordings.
- **Credit notes** are always negative (`-Math.abs(total)`). The pull request says whether this was checked on a real account or only on made-up data.
- **Trust endpoints** from API docs only once a real fetch confirms them. Cloudflare's documented PDF endpoint returns 404; the dashboard's works.

### Selectors and language

- **By role and text** (`getByRole`, `getByLabel`) or the portal's internal JSON endpoints, no generated CSS classes.
- **Better without language:** roles without a name, links and `href`, `data-` attributes, the JSON calls behind the page.
- **Text only** in the language of the country folder. Exception: Amazon.de takes it from your account, so the recipe reads that too.

The browser speaks the language of the recipe's country, with its time zone. Your own recipes follow by their ID.

| Folder | Language and time zone |
| --- | --- |
| `recipes/de/` | German (`de-DE`), Berlin |
| `recipes/uk/` | British English (`en-GB`) |
| `recipes/global/` | English (`en-US`), your computer's time zone |

A country Abgeholt doesn't know yet gets the browser's defaults; add it in `src/recipe/recipe-path.ts`.

### Missing data is an error

A step fails instead of reporting “0 invoices” if:

- the portal's answer lacks the list,
- an entry has no readable date,
- an entry in the fetch period lacks its `id` or an amount the list otherwise shows.

Entries dated before `since` may be skipped, and an explicitly empty list may stay empty. Add a test and check that it
fails without the check.
