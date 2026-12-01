---
name: browser-profile
description: "Eigenes Browserprofil für Abgeholt anlegen und starten (Brave, Chrome, Chromium, Edge, Vivaldi; nativ, Flatpak oder macOS), mit Remote-Debugging auf 127.0.0.1, und den Playwright MCP daran anschließen. Vor dem ersten Rezept, wenn ein Abruf „Browser nicht erreichbar“ meldet oder ein Agent das Profil per MCP bedienen soll."
---

# Browserprofil

Abgeholt und der Agent arbeiten in einem **eigenen** Profil, nie im Alltagsprofil des Nutzers. Der Nutzer
meldet sich dort selbst bei den Portalen an; der Agent tippt keine Passwörter.

## Starten

```sh
scripts/browser-profile.sh detect                          # welche Browser gibt es?
scripts/browser-profile.sh start                           # erster gefundener: Brave, Chrome, Chromium, Edge, Vivaldi
scripts/browser-profile.sh start --browser chrome --port 9224 --name arbeit
scripts/browser-profile.sh status                          # antwortet der CDP-Port?
scripts/browser-profile.sh desktop --browser brave         # Starter im Anwendungsmenü (Linux)
```

Vorgaben: Name `abgeholt`, Port **9223** (9222 ist oft schon von anderen Agenten belegt). Profilordner:

| Installation | Ordner |
| --- | --- |
| nativ (Linux) | `~/.config/abgeholt/profiles/<browser>-<name>` |
| Flatpak | `~/.var/app/<App-ID>/config/<Herstellerordner>/Abgeholt-<name>` (die Sandbox schreibt nur dort) |
| macOS | `~/Library/Application Support/Abgeholt/profiles/<browser>-<name>` |

Der Debug-Port hört nur auf 127.0.0.1. Läuft dasselbe Profil schon ohne Port, öffnet der Browser ihn nicht:
Fenster des Profils schließen, neu starten.

## Anschließen

- **Abgeholt:** im Konto eines Browser-Rezepts als CDP-Endpunkt `http://127.0.0.1:9223` eintragen.
- **Playwright MCP** für den Agenten: `.mcp.json` im Repo (Server `abgeholt-browser`) zeigt auf Port 9223.
  Anderer Port: `--cdp-endpoint` dort anpassen oder lokal in `.mcp.json` überschreiben, nicht committen.
- **Ohne MCP:** `chromium.connectOverCDP("http://127.0.0.1:9223")` aus `playwright`; `browser.close()` trennt
  nur, der Browser läuft weiter.

## Anmelden

Nach dem Start den Nutzer bitten, sich im Fenster „Abgeholt-Browser“ beim Portal anzumelden (2FA inklusive).
Prüfen, ob es geklappt hat, mit `isLoggedIn` des Rezepts oder einem Blick per MCP auf die Rechnungsseite.
