---
description: How Abgeholt signs in to portals – login window, stored session per account, automatic login with credentials and TOTP, codes by SMS or e-mail.
---

# Signing in

API recipes only need a token. With browser recipes, Abgeholt signs in to the portal the way you do – and then
keeps the **session**, not your password.

## In this order { #in-dieser-reihenfolge }

1. **Session valid?** Before every fetch, the recipe checks whether the stored session is still signed in. It
   usually lasts for weeks.
2. **Sign in automatically**, if credentials are stored on the account and the recipe supports login. Abgeholt
   generates the TOTP code itself from the stored secret.
3. **Otherwise “sign-in required”.** A click on **Sign in** opens a window with the portal's real login page. You
   sign in – with 2FA, captcha, passkey, whatever the portal wants. Abgeholt notices when it has worked, stores the
   session and closes the window.

Each account has its own session, encrypted in the data folder. That way two accounts at the same portal work too,
say a private and a business one.

## Storing credentials (optional) { #zugangsdaten-hinterlegen-optional }

Under **Accounts › Edit › Sign in automatically**, for recipes that support it:

- **User name or e-mail** and **Password**
- **TOTP secret**: from setting up the authenticator app, that is the text behind the QR code (Base32) or the
  `otpauth://` link.

Everything is stored encrypted; the API only returns *that* something is stored. Leaving a field empty keeps the
stored value, `-` deletes it.

## Codes during a fetch { #codes-wahrend-eines-abrufs }

**By e-mail, automatically:** Under **Settings › Mailbox for one-time codes** you add a mailbox via IMAP
(templates for Gmail, GMX, web.de, Posteo and mailbox.org; Gmail, GMX and web.de need an app password). If a
portal sends a code by e-mail when signing in, Abgeholt waits up to two minutes for the sender's new mail and reads
the code from it. It opens the folder read-only, reads only the newest mails and changes nothing. The password is
stored encrypted like the other logins. Ideally, use a mailbox or a folder that only receives such mails.

**By SMS, or without a mailbox:** The fetch shows **“waiting for you”** and the app opens a dialog. It waits up
to 10 minutes, then the fetch ends with “input needed”.

## On a server { #auf-einem-server }

Fetches run headless and don't need a screen. For the login window, you sign in on your own computer and transfer
the session with `PUT /api/v1/accounts/{id}/session` (Playwright `storageState`), or you store credentials.
