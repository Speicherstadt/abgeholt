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
(templates for Gmail, GMX, web.de, Posteo, mailbox.org and Microsoft; Gmail, GMX and web.de need an app password). If a
portal sends a code by e-mail when signing in, Abgeholt waits up to two minutes for the sender's new mail and reads
the code from it. It opens the folder read-only, reads only the newest mails and changes nothing. The password is
stored encrypted like the other logins. Ideally, use a mailbox or a folder that only receives such mails.

### Microsoft mailboxes { #microsoft }

Microsoft (Outlook.com, Hotmail, Microsoft 365) rejects signing in with a password, so there is no password field
for it. Choose **Microsoft** as provider, enter your address and click **Connect with Microsoft**:

1. Abgeholt shows a code and a link to Microsoft (`microsoft.com/devicelogin`).
2. Open the link, enter the code and sign in with your Microsoft account. Microsoft asks whether Abgeholt may read
   your mail (IMAP) and send mail (SMTP); confirm.
3. Back in Abgeholt the mailbox shows **Connected to …**. **Test connection** checks it.

The connection also works for [sending by e-mail](weitergabe.md#per-e-mail), you connect only once. Abgeholt never sees
your password; it keeps only the tokens from Microsoft, encrypted like the other logins, and never shows them in the
interface, the API, the MCP server or a log.

- **Outlook.com:** turn on IMAP first: on outlook.com under **Settings › Mail › Forwarding and IMAP**, switch on
  “Let devices and apps use IMAP” ([Microsoft's guide](https://support.microsoft.com/en-us/office/pop-imap-and-smtp-settings-for-outlook-com-d088b986-291d-42b8-9564-9c414e2aa040)).
- **Company accounts (Microsoft 365):** if your company does not let users approve apps themselves, Microsoft says
  that an administrator has to approve Abgeholt. Ask your IT; afterwards connect again. Your company can also block
  IMAP or SMTP for your mailbox; then sign-in fails even with approval.
- **Your own app (optional):** under **Your own app at Microsoft** you can enter the client ID of an app you
  registered in [Microsoft Entra](https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app)
  yourself, and a tenant (empty means `common`, personal and company accounts). The app needs “Allow public client
  flows” and the delegated permissions `IMAP.AccessAsUser.All`, `SMTP.Send` and `offline_access`, no client secret.
  As long as Abgeholt does not ship its own client ID, this field is required.
- **No longer valid:** if the connection expires or you remove Abgeholt's access in your Microsoft account, the test
  and the fetch say so, and the mailbox offers **Reconnect**.

**By SMS, or without a mailbox:** The fetch shows **“waiting for you”** and the app opens a dialog. It waits up
to 10 minutes, then the fetch ends with “input needed”.

## On a server { #auf-einem-server }

Fetches run headless and don't need a screen. For the login window, you sign in on your own computer and transfer
the session with `PUT /api/v1/accounts/{id}/session` (Playwright `storageState`), or you store credentials.
