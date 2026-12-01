---
description: Wie sich Abgeholt bei Portalen anmeldet – Login-Fenster, gespeicherte Sitzung pro Konto, automatischer Login mit Zugangsdaten und TOTP, Codes per SMS oder E-Mail.
---

# Anmelden

API-Rezepte brauchen nur ein Token. Bei Browser-Rezepten meldet sich Abgeholt im Portal an wie du – und merkt
sich danach die **Sitzung**, nicht dein Passwort.

## In dieser Reihenfolge

1. **Sitzung gültig?** Vor jedem Abruf prüft das Rezept, ob die gespeicherte Sitzung noch angemeldet ist. Meist
   hält sie Wochen.
2. **Automatisch anmelden**, wenn am Konto Zugangsdaten hinterlegt sind und das Rezept einen Login kann. Den
   TOTP-Code erzeugt Abgeholt selbst aus dem hinterlegten Geheimnis.
3. **Sonst „Anmeldung nötig“.** Ein Klick auf **Anmelden** öffnet ein Fenster mit der echten Login-Seite des
   Portals. Du meldest dich an – mit 2FA, Captcha, Passkey, was das Portal eben will. Abgeholt erkennt, wann es
   geklappt hat, speichert die Sitzung und schließt das Fenster.

Jedes Konto hat seine eigene Sitzung, verschlüsselt im Datenordner. So gehen auch zwei Konten beim selben
Portal, etwa privat und Firma.

## Zugangsdaten hinterlegen (optional)

Unter **Konten › Bearbeiten › Automatisch anmelden**, bei Rezepten, die das können:

- **Benutzername oder E-Mail** und **Passwort**
- **TOTP-Geheimnis**: aus der Einrichtung der Authenticator-App, also der Text hinter dem QR-Code (Base32) oder
  der `otpauth://`-Link.

Alles liegt verschlüsselt; die API gibt nur zurück, *dass* etwas gespeichert ist. Leer lassen behält den
gespeicherten Wert, `-` löscht ihn.

## Codes während eines Abrufs

**Per E-Mail, automatisch:** Unter **Einstellungen › Postfach für Einmalcodes** hinterlegst du ein Postfach per
IMAP (Vorlagen für Gmail, GMX, web.de, Posteo und mailbox.org; Gmail, GMX und web.de brauchen ein App-Passwort).
Schickt ein Portal beim Anmelden einen Code per Mail, wartet Abgeholt bis zu zwei Minuten auf die neue Mail des
Absenders und liest den Code heraus. Es öffnet den Ordner nur lesend, liest nur die neuesten Mails und ändert
nichts. Das Passwort liegt verschlüsselt wie die übrigen Zugänge. Am besten nimmst du ein Postfach oder einen
Ordner, in dem nur solche Mails landen.

**Per SMS, oder ohne Postfach:** Der Abruf steht auf **„wartet auf dich“** und die App zeigt einen Dialog. Er
wartet bis zu 10 Minuten, dann endet der Abruf mit „Eingabe nötig“.

## Auf einem Server

Die Abrufe laufen headless und brauchen keinen Bildschirm. Für das Login-Fenster meldest du dich auf deinem
Rechner an und überträgst die Sitzung mit `PUT /api/v1/accounts/{id}/session` (Playwright-`storageState`), oder
du hinterlegst Zugangsdaten.
