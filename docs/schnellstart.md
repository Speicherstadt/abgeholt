---
description: Install and start Abgeholt, add the first account and fetch invoices. With all settings.
---

# Quick start

## As an app { #als-app }

Under [Releases](https://github.com/Speicherstadt/abgeholt/releases/latest), download the file for your system
(`abgeholt-linux-x64`, `abgeholt-windows-x64.exe`, `abgeholt-darwin-arm64` …) and install it once:

```sh
chmod +x abgeholt-linux-x64          # on Linux and macOS
./abgeholt-linux-x64 install         # Windows: abgeholt-windows-x64.exe install
```

This copies Abgeholt to a fixed location (`~/.local/bin/abgeholt`, on Windows
`%LOCALAPPDATA%\Programs\Abgeholt\abgeholt.exe`), starts it from now on when you log in, adds an entry to the start
menu on Linux and Windows, and opens the interface in its own window, without an address bar and with its own icon
in the taskbar. All it takes is Chrome, Edge, Brave or Chromium (on Windows Chrome, Edge or Brave), otherwise the
Chromium that Abgeholt brings along for the portals, and on Linux, as a last resort, a browser as a Flatpak (the
taskbar under Wayland then shows that browser's icon); without one of them, a browser tab opens. You can change
this under **Settings › About › Open as**. The interface is always at <http://localhost:4317>;
`abgeholt open` opens it and starts Abgeholt if it isn't running. `abgeholt uninstall` undoes all this; your
data stays.

**AppImage (Linux):** `abgeholt-x86_64.AppImage` (or `abgeholt-aarch64.AppImage`) runs without installing:
`chmod +x` and start it, it opens the interface right away; started again, it opens the window of the running
Abgeholt. AppImageLauncher or Gear Lever add it to the start menu and update it from the releases. Abgeholt then
runs while you use it, not from login. For that, run `./abgeholt-x86_64.AppImage install` instead: it sets
Abgeholt up like the plain file above, you no longer need the AppImage, and updates work as described below.

**Update:** download the new file and run `install` again. It replaces the running version and restarts it;
accounts, invoices and settings stay.

For the portals, Abgeholt needs an installed **Google Chrome, Microsoft Edge, Brave or Chromium** (not as a Flatpak
or Snap). The file isn't signed yet for Windows and macOS: the system warns you on the first start.

## From source { #aus-dem-quellcode }

Requirements: [Bun](https://bun.sh/) 1.4 and Git.

```sh
git clone https://github.com/Speicherstadt/abgeholt && cd abgeholt
bun install
bunx playwright install chromium   # browser for browser recipes, if no Chrome is installed
bun run build
bun run start                      # http://localhost:4317
```

`bun run app` builds the app as a single file into `out/`.

## The first account { #das-erste-konto }

1. **Accounts › Add account**, choose a [recipe](rezepte.md) and give it a name. If your portal is missing, your
   agent builds the recipe with you: **Recipes › Create recipe** ([Developing recipes](rezepte-entwickeln.md#aus-der-app)).
2. For an **API recipe**, enter the token; how to create it is described in the recipe under “Requirements”.
   For a **browser recipe**, save and then click **Sign in**: the portal's login page opens
   ([Signing in](anmelden.md)).
3. **Fetch.** The first fetch goes back one year, every later one starts from the last successful fetch (with 31
   days of overlap, for late invoices). Under **Log** you see every step.
4. Under **Invoices** you can then view and download them; under **Forwarding** you send them
   [to Haben or another app](weitergabe.md).
5. Under **Settings › Fetching › Fetch automatically**, Abgeholt fetches all accounts daily at the time you choose,
   as long as it is running, and catches up on a missed fetch at the next start. If an account needs you
   (sign-in, code, error), it notifies you on the desktop.

![Accounts in Abgeholt: Amazon, Cloudflare, GitHub, mobile contract and eBay with sign-in, last fetch and result](assets/screenshots/konten-hell.png#only-light)
![Accounts in Abgeholt, dark theme](assets/screenshots/konten-dunkel.png#only-dark)

## Data and security { #daten-und-sicherheit }

Abgeholt only listens on 127.0.0.1 and has no login of its own; it rejects requests from other websites (different
host or origin). All data is in the data folder: from source `data/`, as an app
`~/.local/share/abgeholt` (Linux), `%LOCALAPPDATA%\Abgeholt` (Windows) or
`~/Library/Application Support/Abgeholt` (macOS). The table lists the paths inside it:

| File | Contents |
|---|---|
| `abgeholt.db` | SQLite: accounts, fetches, invoices, webhook destinations, deliveries, settings |
| `invoices/<recipe>/` | The invoices as PDF or XML |
| `secret.key` | Key that encrypts sessions, tokens, credentials and webhook headers (AES-256-GCM) in the database |
| `recipes/<id>/` | Your own recipes, by you or your agent ([Developing recipes](rezepte-entwickeln.md#aus-der-app)); next to them `src/recipe/contract.ts`, the contract they import |
| `window/` | Browser profile of the app window (size, position) |

Back up the data folder as a whole; without `secret.key` the stored logins are lost, the invoices are not.

## Settings { #einstellungen }

| Environment variable | Default | Purpose |
|---|---|---|
| `ABGEHOLT_DATA` | `./data`, as an app the system's folder | Data folder |
| `ABGEHOLT_RECIPES` | `./recipes` | From source only: folder with the built-in recipes (your own are in the data folder) |
| `ABGEHOLT_PORT` | `4317` | Port |
| `ABGEHOLT_HOST` | `127.0.0.1` | Address; from outside only with an [API token](ki-assistenten.md#rest-mit-token), without a token only from localhost |
| `ABGEHOLT_BROWSER` | – | Path to Chrome or Brave instead of Playwright's Chromium |
| `ABGEHOLT_HEADFUL` | – | `1`: run fetches visibly, for debugging |
| `ABGEHOLT_CDP` | – | For development only: use a running browser with remote debugging |
| `ABGEHOLT_RECIPES_REPO` | `Speicherstadt/abgeholt` | For development only: repository (`owner/name`) that submitted recipes go to |
