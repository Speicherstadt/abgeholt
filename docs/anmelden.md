---
title: Sign in to portals, with 2FA and codes
description: >-
  Sign in once in the portal's real window and Abgeholt keeps the session. Or let it sign in itself, with TOTP and
  codes read from your mailbox.
---

# Signing in

API recipes only need a token. With browser recipes, Abgeholt signs in to the portal the way you do, and then
keeps the **session**, not your password.

**Jump to:** [forget a session](#sitzung-vergessen) · [sign-in method](#anmeldeweg) · [store credentials](#zugangsdaten-hinterlegen-optional) · [codes by e-mail or SMS](#codes-wahrend-eines-abrufs) · [Microsoft](#microsoft) · [server](#auf-einem-server)

## In this order { #in-dieser-reihenfolge }

1. **Session valid?** Before every fetch, the recipe checks whether the stored session is still signed in. It
   usually lasts for weeks.
2. **Sign in automatically** with stored credentials or a [credential source](zugangsdaten-quellen.md), if the recipe supports it. TOTP codes come from the secret.
3. **Otherwise “sign-in required”.** Click **Sign in**, sign in on the portal's real login page, and Abgeholt stores the session.

Added credentials after “sign-in required”? Then the button says **Fetch again**, and that fetch signs in by itself. If
the automatic sign-in failed or the session expired mid-fetch, the button stays **Sign in**; **Fetch again** is in the
menu next to it. A new account with credentials needs no **Sign in** either: **Fetch** signs in by itself.

The window takes whatever the portal wants: 2FA, captcha or passkey. It closes once sign-in has worked. “Sign-in
required” can also come mid-fetch, when the recipe notices the session expired
([rule for recipes](rezepte-entwickeln.md#von-hand)).

Each account has its own session, encrypted in the data folder. That way two accounts at the same portal work too,
say a private and a business one.

## Forgetting a session { #sitzung-vergessen }

Signed in with the wrong portal account, or want to check new credentials? In the menu **⋯** of the
account, choose **Forget session**. Only accounts with a stored session have it.

- **Afterwards:** the account shows “not signed in”. If it [signs in automatically](#zugangsdaten-hinterlegen-optional), the next fetch does so again. Otherwise click **Sign in**.
- **Stays:** credentials and invoices. You are not signed out at the portal; the session there ends when it expires.
- **Not possible** while a fetch runs or the login window is open: either could save its session again afterwards.

## Choosing the sign-in method { #anmeldeweg }

Many portals offer several ways to sign in. If the recipe lists them, choose yours under **Accounts › Edit › Sign-in**;
the form then shows only the fields it needs. The recipe catalog shows the methods too.

| Method | Automatic | Needs |
|---|---|---|
| Password | yes, if the recipe supports it | user name, password, TOTP secret if the portal asks for one |
| Code by e-mail or SMS | yes, if the recipe supports it | only the user name; no password |
| Google, Apple, Microsoft, passkey | no | the sign-in window |

Abgeholt never signs in to Google, Apple or Microsoft for you: it would need the password and second factor of that
account. Choose the method, save, and click **Sign in**. When the session expires, sign in there again. We have not yet
tested signing in with Google in the window at a real portal; Google may reject the browser.

If a recipe no longer offers the method you chose, fetches keep working until the session expires. Then the fetch ends
with “sign-in required” and says so. Abgeholt does not switch to another method by itself.

## Storing credentials (optional) { #zugangsdaten-hinterlegen-optional }

Under **Accounts › Edit › Sign in automatically**, for recipes and methods that support it, choose:

- **Enter here:** **User name or e-mail**, **Password** and the **TOTP secret** of your authenticator app.
- **From a source:** a **Template** and a **Reference**. Abgeholt fetches name, password and TOTP only when signing in ([Credential sources](zugangsdaten-quellen.md)).

The TOTP secret is the text behind the QR code (Base32) or the `otpauth://` link. Everything is stored encrypted.
When you open the form again, the user name is filled in; password and TOTP secret show “•••••• saved”, because
the app never hands them out again. Leaving one of them empty keeps the stored value, `-` deletes it; clearing the
user name deletes it.

## Codes during a fetch { #codes-wahrend-eines-abrufs }

### By e-mail, automatically

1. Add a mailbox via IMAP under **Settings › Mailbox for one-time codes**.
2. When a portal sends a code, Abgeholt waits up to two minutes for the sender's new mail and reads the code.

- **Templates:** Gmail, GMX, web.de, Posteo, mailbox.org and Microsoft. Gmail, GMX and web.de need an app password.
- **Read only:** it opens the folder read-only, reads only the newest mails and changes nothing.
- **Storage:** the password is encrypted like the other logins. If you change the server, enter it again.
- **Tip:** use a mailbox or folder that only receives such mails.

### By SMS, or without a mailbox

The fetch shows **“waiting for you”** and the app opens a dialog. It waits up
to 10 minutes, then the fetch ends with “input needed”.

### Microsoft mailboxes { #microsoft }

Outlook.com, Hotmail and Microsoft 365 reject a password. You [register your own app once and connect the
mailbox](microsoft-postfach.md), also for <span id="microsoft-send"></span>[sending only](microsoft-postfach.md#microsoft-send).

## On a server { #auf-einem-server }

Fetches run headless and don't need a screen. For the login window, you sign in on your own computer and transfer
the session with `PUT /api/v1/accounts/{id}/session` (Playwright `storageState`), or store credentials or use a
[credential source](zugangsdaten-quellen.md) for automatic login.
