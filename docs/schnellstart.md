---
title: Install Abgeholt and fetch your first invoice
description: >-
  Download Abgeholt, install it on Linux, Windows or macOS, add an account and fetch your invoices in a few
  minutes. With update and settings.
---

# Quick start

Install Abgeholt, add a portal account and fetch your first invoices. You need an installed **Google Chrome,
Microsoft Edge, Brave or Chromium** (not as a Flatpak or Snap) for the portals in the browser.

**Jump to:** [install](#als-app) · [first account](#das-erste-konto) · [update](#update) · [settings](#einstellungen)

## As an app { #als-app }

The file isn't signed yet for Windows and macOS: the system warns you on the first start.

1. Download the file for your system under [Releases](https://github.com/Speicherstadt/abgeholt/releases/latest): `abgeholt-linux-x64`, `abgeholt-windows-x64.exe`, `abgeholt-darwin-arm64` …
2. Open a terminal in your download folder (Windows: PowerShell) and install it once.

On Linux and macOS, with the name of your file:

```sh
chmod +x abgeholt-linux-x64
./abgeholt-linux-x64 install
```

On Windows:

```powershell
.\abgeholt-windows-x64.exe install
```

Abgeholt now starts when you log in and opens in its own window. The interface is always also at <http://localhost:4317>.
- `abgeholt open` opens the window again and starts Abgeholt if needed.
- `abgeholt uninstall` removes it; your data stays.

??? note "What `install` does, and how the window opens"

    - **Copy:** to `~/.local/bin/abgeholt`, on Windows `%LOCALAPPDATA%\Programs\Abgeholt\abgeholt.exe`.
    - **Autostart** at log in, and a start menu entry on Linux and Windows.
    - **Window:** its own, without address bar and with its own taskbar icon. It needs Chrome, Edge, Brave or Chromium (on Windows not Chromium).
    - **Fallbacks:** the Chromium Abgeholt brings for the portals; on Linux a Flatpak browser (Wayland shows that browser's icon); else a tab.
    - **Change it** under **Settings › About › Open as**.

### AppImage (Linux) { #appimage }

`abgeholt-x86_64.AppImage` (or `abgeholt-aarch64.AppImage`) runs without installing: `chmod +x` and start it, it
opens the interface right away. Started again, it opens the window of the running Abgeholt.

- **Start menu:** AppImageLauncher or Gear Lever add it and update it from the releases.
- **Not from login:** Abgeholt then runs only while you use it.
- **Install instead:** `./abgeholt-x86_64.AppImage install` sets it up like the plain file; you no longer need the AppImage.

## The first account { #das-erste-konto }

The empty **Accounts** page shows the way in three steps: account, sign in, destination.

!!! warning "The start date can't be changed later"

    In step 3 you choose how far back Abgeholt goes. Older invoices can still be fetched, but only through the
    [API](api.md#startdatum).

    The date the portal reports counts. Amazon reports the order date, so the invoice for an older order doesn't come
    along. An invoice that appears late with an earlier date is never fetched on its own.

1. **Accounts › Add account**, search your portal, choose its [recipe](rezepte.md) and name the account.
2. **API recipe:** enter the token, as the recipe describes under “Requirements”. **Browser recipe:** save, then click **Sign in** ([Signing in](anmelden.md)). With stored credentials, go straight to **Fetch**.
3. Under **Fetch invoices**, choose how far back: **Only new from today**, **1 year** (default) or **From date**.
4. **Fetch.** Under **Invoices** you can then view and download them.

Your portal is missing? **Recipes › Create recipe** lets your agent build it with you
([Developing recipes](rezepte-entwickeln.md#aus-der-app)).

![Accounts in Abgeholt: Amazon, Cloudflare, GitHub, mobile contract and eBay with sign-in, destinations, last fetch and the next step](assets/screenshots/konten-hell.png#only-light)
![Accounts in Abgeholt, dark theme](assets/screenshots/konten-dunkel.png#only-dark)

??? note "How the start date and later fetches work"

    - **First fetch** starts at the start date, even if it runs later or a first attempt failed.
    - **Later fetches** start from the last successful one, with 31 days of overlap for late invoices, never before the start date.
    - **Report date:** the start date is compared with the date the recipe reports, not with when it was fetched.
    - **Abort:** a fetch stops after two hours or when you quit; what was downloaded is kept.
    - **Log:** menu **⋯** of the account › **Log** shows every step.

## Send and export { #weiter }

- **Forward:** under **Forwarding** you send invoices [to Haben or another app](weitergabe.md). The first fetch of a new account sends nothing yet: the account [asks first](weitergabe.md#erster-abruf).
- **Which accounts:** a new account goes to every destination with all accounts ([choose](weitergabe.md#konten-je-ziel)).
- **For your tax advisor:** under **Invoices**, choose a **Period** (a year, a month or your own dates) and click **Export as ZIP**.

The ZIP holds every document matching the filters, also those not in the list yet, plus a CSV list. The German
interface writes the CSV with semicolons, decimal commas and German dates.

??? note "Columns of the CSV and missing files"

    Date, account, portal, kind, number, title, amount, currency, file. A file missing from the data folder is marked
    in the list.

## Fetch automatically { #automatisch }

Turn on **Settings › Fetching › Fetch automatically** and Abgeholt fetches all accounts daily at your time. It runs
only while Abgeholt runs and catches up a missed fetch at the next start.

After the first successful fetch of your first account, the Accounts page offers this. Nothing is on until you turn
it on, and turning it on fetches once right away. If an account
needs you (sign-in, code, error, the question after the first fetch), a desktop notification tells you.

## Update Abgeholt { #update }

Abgeholt shows “New version” with a link in the sidebar and under **Settings › About**; it never installs anything
itself. Download the new file and run `install` again. It replaces the running version and restarts it; accounts, invoices
and settings stay.

### What the update check sends

At most once a day, from right after its first start: one anonymous
`GET https://api.github.com/repos/Speicherstadt/abgeholt/releases/latest`, without account, identifier or version
number. GitHub sees your IP address, as with any request. Switch it off under **Settings › About › Tell me about new
versions**. Run from source, Abgeholt doesn't ask.

## From source { #aus-dem-quellcode }

You need [Bun](https://bun.sh/) 1.4 and Git.

```sh
git clone https://github.com/Speicherstadt/abgeholt && cd abgeholt
bun install
bunx playwright install chromium   # browser for browser recipes, if no Chrome is installed
bun run build
bun run start                      # http://localhost:4317
```

`bun run app` builds the app as a single file into `out/`.

## Data and security { #daten-und-sicherheit }

Abgeholt keeps its data in one folder on your computer and by default only listens on 127.0.0.1. Where the files are, who can
reach the interface and how to protect them: [Data and security](daten-und-sicherheit.md).

## Settings { #einstellungen }

| Environment variable | Default | Purpose |
|---|---|---|
| `ABGEHOLT_DATA` | `./data`, as an app the system's folder | Data folder |
| `ABGEHOLT_RECIPES` | `./recipes` | From source only: folder with the built-in recipes (your own are in the data folder) |
| `ABGEHOLT_TARGETS` | `./targets` | From source only: folder with the [destination templates](vorlagen-schreiben.md) |
| `ABGEHOLT_PORT` | `4317` | Port |
| `ABGEHOLT_HOST` | `127.0.0.1` | Address; from outside only with an [API token](ki-assistenten.md#rest-mit-token), without a token only from localhost |
| `ABGEHOLT_BROWSER` | – | Path to Chrome or Brave instead of Playwright's Chromium |
| `ABGEHOLT_HEADFUL` | – | `1`: run fetches visibly, for debugging |
| `ABGEHOLT_CDP` | – | For development only: use a running browser with remote debugging |
| `ABGEHOLT_RECIPES_REPO` | `Speicherstadt/abgeholt` | For development only: repository (`owner/name`) that submitted recipes go to |
