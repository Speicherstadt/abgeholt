<div align="center">

<h1>Your invoices? Abgeholt.</h1>

**No more portal marathon at the end of the month.** *Abgeholt* is German for “picked up”.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/rechnungen-dunkel.png">
  <img src="docs/assets/screenshots/rechnungen-hell.png" alt="Abgeholt: invoices from Amazon, Cloudflare, GitHub, eBay and smartmobil with search, filters, amount and status of forwarding to Haben" width="900">
</picture>

Abgeholt fetches your invoices from online portals, from Amazon to your mobile provider, and hands them on,
for example to the document archive [Belegt](https://belegt.store/) or the bookkeeping app [Haben](https://haben.app/). Open source, on your own computer, no subscription and
without your credentials sitting with a third-party service.

![Status: In development](https://img.shields.io/badge/Status-In%20development-d0683f)
[![CI](https://github.com/Speicherstadt/abgeholt/actions/workflows/ci.yml/badge.svg)](https://github.com/Speicherstadt/abgeholt/actions/workflows/ci.yml)
[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-blue)](LICENSE)
[![Recipes](https://img.shields.io/badge/Recipes-14-16a34a)](recipes/)
[![Docs](https://img.shields.io/badge/Docs-speicherstadt.org%2Fabgeholt-4f46e5?logo=zensical&logoColor=white)](https://speicherstadt.org/abgeholt/)
[![Demo](https://img.shields.io/badge/Demo-speicherstadt.org%2Fabgeholt%2Fdemo-16a34a)](https://speicherstadt.org/abgeholt/demo/)

[Why?](#why-abgeholt) •
[Features](#features) •
[Recipes](#recipes) •
[Quick start](#quick-start) •
[Developing recipes](#developing-recipes) •
[FAQ](#faq) •
[Documentation](https://speicherstadt.org/abgeholt/) •
[Development](#development)

🖱️ **[Try the demo](https://speicherstadt.org/abgeholt/demo/)**: with sample data, in your browser, no installation •
🖼️ **[Tour in pictures](https://speicherstadt.org/abgeholt/#rundgang)**: accounts, invoices, forwarding and recipes

</div>

> [!WARNING]
> **In development:** Abgeholt is young. Recipes break when a portal changes; the fetch then shows in which
> step, and an agent repairs the recipe. Check the first fetches of a new recipe by hand.

## Why Abgeholt?

**Because you don't want to make the rounds of twenty customer portals every month.** 🧾

Phone, hosting, Amazon, eBay, cloud services: every invoice sits in a different portal, behind a different
login, in the menu “Account › Billing › Receipts › Download”. Services that do this for you cost money every
month and want your passwords for it. Abgeholt does the same on your own computer.

- **Set it up once, then it runs**: add an account, sign in once, “Fetch”. Every invoice arrives exactly
  once, even on the hundredth fetch.
- **Your access stays with you**: sessions, tokens and (optionally) passwords are stored encrypted in your
  data folder. No account with us, no cloud in between.
- **No AI at runtime**: a recipe plays back a fixed path, step by step. That is fast,
  traceable and costs no tokens. The AI only helps with writing and repairing the recipes.
- **Open on all sides**: REST API with OpenAPI and file webhooks. Ready-made templates for the document archive
  [Belegt](https://belegt.store/) and the bookkeeping app [Haben](https://haben.app/); any other app with an
  upload interface, such as Paperless-ngx, can be supplied the same way.

## Features

| Area | What Abgeholt can do |
|---|---|
| 🔌 **Recipes** | One folder per portal. **API recipes** use the portal's interface with a token, **browser recipes** click through the portal with Playwright, headless in the background |
| 🔐 **Sign-in** | Login window with the portal's real page (2FA, captcha, passkey – everything you would do anyway); Abgeholt remembers the session, not your password. Optional automatic login with stored credentials and TOTP; Abgeholt reads codes sent by email from your mailbox, codes sent by SMS the app asks for in a dialog |
| 👥 **Accounts** | Several accounts with the same portal (personal and business), each with its own session |
| 📥 **Fetch** | One click fetches everything new; the first time one year back, after that from the last successful fetch with one month of overlap. Anything already fetched is never downloaded twice. If you like, daily on its own, with a desktop notification when an account needs you |
| 💻 **App** | One file for Linux, Windows and macOS: run `install` once, then Abgeholt starts when you log in; the interface opens as its own window or in the browser |
| 🧾 **Invoices** | List with date, amount and portal, preview of PDF and e-invoice XML, download |
| 📤 **Forwarding** | File webhook for every new invoice (`multipart/form-data`) with ready-made templates for Belegt and Haben, with placeholders, several targets and retries from 1 minute to 24 hours. Template for [Haben](#forwarding-to-belegt-and-haben) |
| 🩺 **Error report** | If a recipe breaks, the fetch names recipe, version and step – exactly what the agent needs for the repair |
| 🤖 **AI assistants** | MCP server at `/api/mcp` as in Haben: “Fetch all new invoices” from Claude Code or Claude Desktop, with API tokens and permissions ([docs](https://speicherstadt.org/abgeholt/ki-assistenten.html)) |
| 🧪 **Your own recipes** | If a portal is missing, your agent builds the recipe with you from the app: open a window, you sign in, it writes and tests ([docs](https://speicherstadt.org/abgeholt/rezepte-entwickeln.html#aus-der-app)) |
| 🧩 **API** | REST at `/api/v1`, description as OpenAPI at `/api/v1/openapi.json`; with an API token also from other programs |

## Recipes

These recipes are included, each tested on a real account:

| Portal | Type | What gets fetched |
|---|---|---|
| [Cloudflare](recipes/global/cloudflare/) | API | Invoices of all accounts, with a token that may only read billing |
| [GitHub](recipes/global/github/) | Browser | Invoices from the payment history, the receipt for refunds |
| [Amazon.de](recipes/de/amazon/) | Browser | Invoices and credit notes per order |
| [eBay.de](recipes/de/ebay/) | Browser | Invoices from commercial sellers, printed as PDF |
| [smartmobil.de](recipes/de/smartmobil/) | Browser | Monthly invoices from the Servicewelt |
| [Google (DE)](recipes/de/google/) | Browser | Invoices from the payments center: Google One with Gemini, Play, Store |
| [Claude](recipes/global/claude/) | Browser | Invoices of the Claude subscription (Pro, Max) |
| [AliExpress (DE)](recipes/de/aliexpress/) | Browser | Receipt of every paid order with payment, taxes and customs, printed as PDF |
| [Temu (DE)](recipes/de/temu/) | Browser | Receipt of every paid order, printed as PDF |
| [Bambu Lab (DE)](recipes/de/bambulab/) | Browser | Invoices and credit notes from the EU Store |
| [Tesla (DE)](recipes/de/tesla/) | Browser | Deposit and final invoice, credit note, subscription invoices per vehicle |
| [CHECK24 (DE)](recipes/de/check24/) | Browser | Insurance policy and premium invoice of the car insurance, invoices and installments for electricity and gas |
| [ddownload (DE)](recipes/de/ddownload/) | Browser | Invoices of premium purchases |
| [Bitwarden](recipes/global/bitwarden/) | API | Invoices of the subscription, with the personal API key (without master password) |

Your portal is missing? Under **Recipes › Create recipe** your agent builds it with you ([Developing recipes](#developing-recipes)), usually in a few minutes.

## Screenshots

<table>
  <tr>
    <td width="50%"><a href="docs/assets/screenshots/konten-hell.png?raw=true"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/konten-dunkel.png"><img src="docs/assets/screenshots/konten-hell.png" alt="Accounts in Abgeholt: Amazon, Cloudflare, GitHub, mobile contract and eBay with sign-in, last fetch and result, with icons for the next step on each row"></picture></a><br><sub><b>Accounts</b>: sign-in, last fetch and the next step per portal</sub></td>
    <td width="50%"><a href="docs/assets/screenshots/rechnungen-hell.png?raw=true"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/rechnungen-dunkel.png"><img src="docs/assets/screenshots/rechnungen-hell.png" alt="Invoices in Abgeholt with search, filter by account and month, totals and status of forwarding to Haben"></picture></a><br><sub><b>Invoices</b>: search, filter, view, download</sub></td>
  </tr>
  <tr>
    <td width="50%"><a href="docs/assets/screenshots/weitergabe-hell.png?raw=true"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/weitergabe-dunkel.png"><img src="docs/assets/screenshots/weitergabe-hell.png" alt="Forwarding in Abgeholt: target Haben and the deliveries with status and last response"></picture></a><br><sub><b>Forwarding</b>: connect Haben, keep an eye on deliveries</sub></td>
    <td width="50%"><a href="docs/assets/screenshots/rezepte-hell.png?raw=true"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/rezepte-dunkel.png"><img src="docs/assets/screenshots/rezepte-hell.png" alt="Recipes in Abgeholt as a catalog: search, filter and one card per portal"></picture></a><br><sub><b>Recipes</b>: catalog with search; if a portal is missing, your agent builds it</sub></td>
  </tr>
</table>

<sub>With made-up sample data (`bun run screenshots`).</sub>

## How it works

```mermaid
flowchart LR
  Portal["🌐 Portal<br/>Amazon, Tesla, Cloudflare …"] -->|"API or browser"| Rezept["📜 Recipe"]
  Rezept --> App["📥 Abgeholt<br/>invoices in the data folder"]
  App -->|"file webhook,<br/>with retries"| Ziele["🗄️ Belegt, 📒 Haben<br/>or any app with upload"]
  Du(["👤 you"]) -.->|"sign in once"| Portal
  Agent(["🤖 your agent"]) -.->|"writes and repairs"| Rezept
```

1. You add an **account**: a recipe plus your access (token or sign-in in the login window).
2. **Fetch** starts the recipe. Browser recipes run in a separate, invisible browser (Chrome, Edge, Brave or Chromium) with the account's
   session. If it has expired, Abgeholt signs in again with stored credentials or asks you
   to click “Sign in”.
3. Every new invoice lands as PDF or XML in your data folder and goes to all enabled targets.

## Abgeholt and the alternatives

| | What it is | Abgeholt |
|---|---|---|
| Invoice fetching services such as GetMyInvoices | Cloud service with a subscription; your portal access is stored with the provider | Runs on your machine, free, access encrypted in your data folder |
| Invoices by email | Arrive on their own, but not from every portal; many only send “Your invoice is ready” with a link | Fetches them where they really are. For the ones by email, Haben has its own [email import](https://haben.app/belege.html#belege-per-e-mail) |
| By hand | Every month log in, click, download, rename, upload | Set up once |

## Quick start

Just want to look first? The [live demo](https://speicherstadt.org/abgeholt/demo/) runs entirely in the browser, with made-up
accounts and invoices: fetch, enter a code, view invoices, forward them to Belegt and Haben. Nothing is saved.

**As an app:** download the file for your system under [Releases](https://github.com/Speicherstadt/abgeholt/releases/latest)
and install it once. Abgeholt then starts when you log in and opens the interface as its own window
or as a browser tab (Settings › About › Open as); it is always at <http://localhost:4317>.

```sh
chmod +x abgeholt-linux-x64 && ./abgeholt-linux-x64 install   # macOS: abgeholt-darwin-arm64, Windows: abgeholt-windows-x64.exe install
```

The portals need an installed Google Chrome, Microsoft Edge, Brave or Chromium (not as Flatpak or
Snap; for the interface window a Flatpak works too).

**From source**, with [Bun](https://bun.sh/) 1.4:

```sh
git clone https://github.com/Speicherstadt/abgeholt && cd abgeholt
bun install
bunx playwright install chromium   # if no Chrome is installed
bun run build
bun run start                      # http://localhost:4317; bun run app builds the app as a single file
```

Then under **Accounts › Add account** choose a recipe, sign in or enter a token, and **Fetch**.

Abgeholt only listens on 127.0.0.1 and has no sign-in of its own. The data is in the data folder (as an app
`~/.local/share/abgeholt` or your system's folder, from source `data/`): database, invoices, your own
recipes and, encrypted with the key `secret.key`, sessions, tokens and credentials. All settings
(port, data folder, browser …) are in the [Quick start](https://speicherstadt.org/abgeholt/schnellstart.html#einstellungen).

## Forwarding to Belegt and Haben

**Belegt**, the document archive of Speicherstadt: under **Forwarding › Connect Belegt** enter address and token.
In [Belegt](https://belegt.store/) you create an API token with the “schreiben” (write) permission under
**Quellen › Schnittstelle**.
Every invoice arrives there as a tamper-proof original, with text recognition and retention period;
Belegt stores the same file only once ([docs](https://speicherstadt.org/abgeholt/weitergabe.html#an-belegt)).

**Haben**, the bookkeeping app: under **Forwarding › Connect Haben** enter address and token. In Haben you create a token under **Einstellungen ›
KI-Assistenten und API** with only the “Belege anlegen” permission (`belege:anlegen`).

| Setting | Value |
| --- | --- |
| URL | `https://<haben>/api/v1/belege` |
| Header | `Authorization: Bearer <Token>` |
| File field | `datei` |
| `externalSource` | `abgeholt` |
| `externalId` | `{{recipe}}:{{invoice_id}}` |
| `dateiname` | `{{recipe}} {{date}} {{invoice_id}}` |

The invoices land in Haben under **Belege** as “Zu prüfen” (to review); Haben reads e-invoices directly, PDFs with AI
if you like. Haben stores every file and every reference only once – sending again is safe.

Other targets work the same way: URL, header, file field and parameters are free, with the placeholders `{{recipe}}`,
`{{recipe_name}}`, `{{account}}`, `{{invoice_id}}`, `{{date}}`, `{{title}}` and `{{filename}}`.

## Developing recipes

**What makes Abgeholt special: an AI agent writes the recipes, but a program runs them.** The agent
explores the portal once, writes the path down as code and tests it in the app. After that the recipe runs
without AI, the same every month.

| Type | When | How |
| --- | --- | --- |
| **API recipe** (`defineApiRecipe`) | The portal has an API with invoices as PDF | `ctx.fetch` with a token the user stores on the account. Always preferred. Example: [`recipes/global/cloudflare/`](recipes/global/cloudflare/) |
| **Browser recipe** (`defineBrowserRecipe`) | No API | Playwright in the portal: `isLoggedIn`, `loginUrl`, optionally `login`. Example: [`recipes/global/github/`](recipes/global/github/) |

### From the app, without the repo

With the app from the release, your own agent builds the recipe via MCP
([docs](https://speicherstadt.org/abgeholt/rezepte-entwickeln.html#aus-der-app)):

1. **Settings › AI and API:** turn on access, create a token with the permission “Develop recipes” and run the
   displayed command `claude mcp add …` (or connect your agent via MCP).
2. **Recipes › Create recipe:** enter the portal and give the task to your agent. It opens the portal in
   a window; you sign in and handle captchas and confirmations yourself. Then it writes and tests the recipe until
   an invoice arrives as PDF. After that it is in the catalog under **Own** and fetches like any other.
3. **Test and submit for everyone** in the recipe's details: checks for personal data and a passed test run,
   signs you in to GitHub with a code and opens the pull request.

```mermaid
sequenceDiagram
  actor Du as You
  participant Agent as Your agent
  participant App as Abgeholt
  participant Portal
  Du->>Agent: “Build a recipe for stadtwerke-xy.de”
  Agent->>App: portal_oeffnen
  App->>Portal: visible window on your computer
  Du->>Portal: sign in, captcha, second factor
  Agent->>App: portal_seite, portal_netzwerk
  Agent->>App: rezept_speichern
  loop until an invoice arrives as PDF
    Agent->>App: rezept_testen
    App-->>Agent: invoices, samples, errors with step
  end
  App-->>Du: recipe under “Own”, add account
```

### In the repo, with an agent

The repo contains two skills for Claude Code and other agents that read skills (`.agents/skills/`):

| Skill | What for |
|---|---|
| [`browser-profile`](.agents/skills/browser-profile/SKILL.md) | Starts a **developer browser profile** (Brave, Chrome, Chromium, Edge, Vivaldi; native, Flatpak or macOS) with debug port 9223 and attaches the Playwright MCP to it. There you sign in to the portal yourself |
| [`recipe-author`](.agents/skills/recipe-author/SKILL.md) | Writes a new recipe or repairs a broken one: check the API, explore the portal, write the recipe, test it in the app, pull request |

This is what it looks like:

1. `bun run browser` starts the developer profile. Sign in to the portal there.
2. Tell your agent: **“Write a recipe for netcup.”**
3. The agent checks whether there is an API. If not, it explores the path to the invoices in the profile, looks
   at the login page in an empty browser (it never sees your credentials), writes
   `recipes/global/netcup/recipe.ts` and a README with the requirements.
4. It adds an account in Abgeholt, takes over your session from the profile
   (`bun scripts/session-from-profile.ts <Konto-ID> netcup.de`), fetches and checks the PDFs.
5. Pull request “Rezept: netcup” – done.

**Repairing** works the same way: “The Amazon recipe breaks in the step ‘Bestellungen lesen’.” The agent replays the
path, adjusts the recipe, bumps the version and tests.

### By hand

1. Create `recipes/global/<name>/recipe.ts` following one of the examples, with `README.md` next to it
   (requirements, a line `Last checked: YYYY-MM-DD`). A recipe that needs the German page goes to
   `recipes/de/<name>/`, its id is `<name>-de` and its README German. The id comes from the folder
   ([`recipes/README.md`](recipes/README.md)), the contract is in [`src/recipe/contract.ts`](src/recipe/contract.ts).
2. `listInvoices` returns `{ id, date, total?, currency?, title?, data? }`, `download` the PDF or XML. Every step gets
   a name with `ctx.step("…")`, so that an error says where it breaks.
3. `bun run start`, add an account, fetch, look at every step in the log. Then `bun run check` and a pull
   request.

**Rules:** no AI at runtime · selectors by role and text or internal JSON endpoints · no
personal data in the repo · read only, never order or cancel · the recipe does not solve captchas, that is what
the login window is for.

## FAQ

<details>
<summary><b>What does Abgeholt cost?</b></summary>

Nothing (AGPL). It runs on your computer or server; AI costs only arise when writing recipes,
not when fetching.
</details>

<details>
<summary><b>Do I have to give Abgeholt my password?</b></summary>

No. The default is the login window: you sign in on the portal's real page, Abgeholt only stores
the session. Only if you want it to sign in again by itself after the session expires do you store
credentials and the TOTP secret – encrypted, and the API never hands them out again.
</details>

<details>
<summary><b>What happens when a portal redesigns its site?</b></summary>

Then the fetch breaks in a named step, for example “amazon-de 1.0.0, Schritt ‚Bestellungen lesen‘”. With
this error report an agent repairs the recipe via the skill `recipe-author`. API recipes break
much less often; that is why they are always the first choice.
</details>

<details>
<summary><b>Does this also run on a server without a screen?</b></summary>

The fetches do, they run headless. Only the login window needs a screen: sign in on your computer
and transfer the session (`PUT /api/v1/accounts/{id}/session`), or store credentials for the
automatic login.
</details>

<details>
<summary><b>Is this allowed?</b></summary>

You fetch your own invoices from your own accounts, just as you would by hand. The portals'
terms of use still apply; some exclude automated access. Read them for the
portals you use.
</details>

<details>
<summary><b>Is this secure?</b></summary>

The code is open; there is no independent audit so far.

- **Secured:** sessions, tokens, credentials and webhook headers are stored only encrypted (AES-256-GCM) in your
  data folder, the API never hands them out. Abgeholt only listens on 127.0.0.1 and rejects requests from other websites
  (different host or origin). Recipes may only import the recipe contract and types from playwright; CI and the app
  check this.
- **Your own recipes are code:** they run without a sandbox with Abgeholt's permissions. That is why the permission
  “Develop recipes” is never preselected for tokens, and deleting only works in the interface.
- **Few dependencies:** few packages at runtime, no component library; `bun audit` checks for known vulnerabilities
  in every CI run.
- **Open to everyone:** please report vulnerabilities confidentially, as described in [SECURITY.md](SECURITY.md).
</details>

<details>
<summary><b>Is Abgeholt developed with AI?</b></summary>

Yes, with coding agents, but not unchecked: every change comes with tests, the
[Werkbank](https://github.com/Speicherstadt/werkbank) checks the rules on the pull request, and a human merges. Every recipe is tested on the real
portal. There is no AI at runtime.
</details>

<details>
<summary><b>Do I need Haben?</b></summary>

No. Abgeholt doesn't depend on any other app: the invoices are in your data folder and in the app, and the
file webhook delivers to any target with an upload interface. With Haben it is just particularly easy.
</details>

## Documentation

Everything in detail: **https://speicherstadt.org/abgeholt/**. To get started, [Quick start](https://speicherstadt.org/abgeholt/schnellstart.html)
and [Signing in](https://speicherstadt.org/abgeholt/anmelden.html); for forwarding, [Forwarding to Belegt and Haben](https://speicherstadt.org/abgeholt/weitergabe.html);
for your own recipes, [Developing recipes](https://speicherstadt.org/abgeholt/rezepte-entwickeln.html); plus the
[REST API](https://speicherstadt.org/abgeholt/api.html) and the [plan](https://speicherstadt.org/abgeholt/plan.html).

## Development

[![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Bun](https://img.shields.io/badge/Bun-000000?logo=bun&logoColor=white)](https://bun.sh)
[![Hono](https://img.shields.io/badge/Hono-OpenAPI-e36002?logo=hono&logoColor=white)](https://hono.dev)
[![Solid](https://img.shields.io/badge/Solid-2-2c4f7c?logo=solid&logoColor=white)](https://www.solidjs.com)
[![Playwright](https://img.shields.io/badge/Playwright-2ead33?logo=playwright&logoColor=white)](https://playwright.dev)
[![SQLite](https://img.shields.io/badge/SQLite-Drizzle-003b57?logo=sqlite&logoColor=white)](https://orm.drizzle.team)

Requirements: Bun 1.4 and Git; Playwright brings Chromium along (`bunx playwright install chromium`).

```sh
bun install
bun run dev                # server with --watch and Vite on http://localhost:5173
bun run check              # types, Biome, module boundaries, Solid 2, Vitest, build
bun run browser            # developer browser profile with debug port 9223 for the agent
```

| Part | Contents |
|---|---|
| `src/recipe` | Recipe contract, execution, browser and login window, TOTP, codes from emails |
| `src/server` | Hono with REST and OpenAPI (`api/`), flows per area (`service/`), SQLite with Drizzle, file webhook, mailbox |
| `src/ui` | Interface in Solid 2 with its own components, in German and English (`messages/`) |
| `recipes` | one folder per portal |
| `.agents/skills` | `recipe-author`, `browser-profile`, `checks` and the shared skills of the Werkbank |

Rules for agents in [`AGENTS.md`](AGENTS.md), design in [`DESIGN.md`](DESIGN.md), for Solid code the reference in
[`docs/solid-2.0/`](docs/solid-2.0/).

## Contributing

Bugs and ideas are welcome as issues, with the [bug report form](https://github.com/Speicherstadt/abgeholt/issues/new?template=fehler.yml)
or the one for [feature requests and new portals](https://github.com/Speicherstadt/abgeholt/issues/new?template=funktionswunsch.yml).
Please report security vulnerabilities privately, see [SECURITY.md](SECURITY.md). What helps most is a **new recipe** for a
portal you use: skill `recipe-author` or [by hand](#by-hand). How to proceed is described in
[CONTRIBUTING.md](CONTRIBUTING.md) and under [Contributing](https://speicherstadt.org/abgeholt/mitwirken.html).
Abgeholt is a German project: issues and pull requests are in German; issues in English are welcome too.

---

<div align="center">

⭐ **Like Abgeholt?** A [star on GitHub](https://github.com/Speicherstadt/abgeholt) helps others find it.

[Report a bug](https://github.com/Speicherstadt/abgeholt/issues/new?template=fehler.yml) &nbsp;·&nbsp; [Suggest an idea](https://github.com/Speicherstadt/abgeholt/issues/new?template=funktionswunsch.yml) &nbsp;·&nbsp; [Try the demo](https://speicherstadt.org/abgeholt/demo/)

More open source apps for your own server, such as the bookkeeping app [Haben](https://haben.app/): **[speicherstadt.org](https://speicherstadt.org)**

<sub>License: <a href="LICENSE">AGPL-3.0</a> · © Tristan Teufel and contributors · Mirror: <a href="https://git.speicherstadt.org/speicherstadt/abgeholt">git.speicherstadt.org</a><br>
Anyone who runs a modified version of Abgeholt for others over a network must offer them the source code (§ 13 AGPL).<br>
For IT service providers and hosters: <a href="https://speicherstadt.org/partner/">partner program</a>.<br>
The portals' terms of use also apply to automated fetching of your own invoices.<br>
Amazon, eBay, GitHub, Cloudflare, smartmobil.de, Google, Claude, Anthropic, AliExpress, Temu, Bambu Lab, Tesla, CHECK24, ddownload, Bitwarden and GetMyInvoices are trademarks of their respective owners; Abgeholt is not affiliated with these companies.</sub>

</div>
