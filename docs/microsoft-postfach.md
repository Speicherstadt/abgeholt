---
title: Connect a Microsoft mailbox or account
description: >-
  Set up Outlook.com, Hotmail or Microsoft 365 for one-time codes and sending: register your own app once, then
  connect with a device code.
---

# Microsoft mailbox

Microsoft (Outlook.com, Hotmail, Microsoft 365) rejects signing in with a password, so there is no password field for
it. Abgeholt does not yet ship its own app at Microsoft, so you register one yourself first, once.

## Register your own app { #registrieren }

You need an Azure account with an active subscription (it can be created for free) and a directory (tenant).
Register in the [Microsoft Entra admin center](https://entra.microsoft.com)
([Microsoft's guide](https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app)).

1. Under **Entra ID › App registrations**, choose **New registration**.
2. **Name** it, for example **Abgeholt**. Microsoft shows this name when you approve the access later.
3. **Supported account types:** **Any Entra ID Tenant + Personal Microsoft accounts**. “Single tenant only” rejects personal accounts such as Outlook.com.
4. Under **Authentication**, turn on **Allow public client flows**.
5. Under **API permissions › Microsoft Graph › Delegated permissions**, add `IMAP.AccessAsUser.All`, `SMTP.Send` and `offline_access`.
6. Note the **Application (client) ID**. You need no client secret.

If you only
[send by e-mail](#microsoft-send), `SMTP.Send` and `offline_access` are enough.

??? note "You may not register apps"

    Members of a tenant may register apps by default. If your company has turned this off, ask your IT
    ([default user permissions](https://learn.microsoft.com/en-us/entra/fundamentals/users-default-permissions)).

## Connect the mailbox { #verbinden }

In Abgeholt, choose **Microsoft** as provider under **Settings › Mailbox for one-time codes**. Enter your address
and, under **Your own app at Microsoft**, the client ID. Leave the tenant empty (`common`, personal and company
accounts) or enter your company's tenant ID or domain.

!!! warning "Outlook.com: turn on IMAP first"

    On outlook.com under **Settings › Mail › Forwarding and IMAP**, switch on “Let devices and apps use IMAP”
    ([Microsoft's guide](https://support.microsoft.com/en-us/office/pop-imap-and-smtp-settings-for-outlook-com-d088b986-291d-42b8-9564-9c414e2aa040)).

1. Click **Connect with Microsoft**: Abgeholt shows a code and `microsoft.com/devicelogin`.
2. Open the page, enter the code and sign in. Microsoft asks whether Abgeholt may read and send mail; confirm.
3. Back in Abgeholt the mailbox shows **Connected**. **Test connection** checks it.

The connection also works for [sending by e-mail](per-e-mail.md), you connect only once. To send with another Microsoft account, see
[sending only](#microsoft-send).

Abgeholt never sees your password. It keeps only Microsoft's tokens, encrypted, and never shows them in the interface, API, MCP server or log.

## If it doesn't work

- **Address rejected:** it must be exactly the account you sign in with, even though **Connected** is shown.
- **Connection no longer valid,** because it expired or you removed Abgeholt's access in your Microsoft account: test and fetch say so, and the mailbox offers **Reconnect** with a note next to its buttons.
- **Company account needs approval:** if users may not approve apps, an administrator has to approve Abgeholt. Ask your IT, then connect again.

??? note "IMAP or SMTP blocked for a company account"

    Your company can block IMAP or SMTP for your mailbox; then sign-in fails even with approval. You can't turn them
    on yourself.

    An administrator turns on IMAP and **Authenticated SMTP** per mailbox: Microsoft 365 admin center ›
    **Users › Active users** › the user › **Mail › Manage email apps**. It can take a while to apply
    ([Microsoft's guide](https://learn.microsoft.com/en-us/exchange/clients-and-mobile-in-exchange-online/authenticated-client-smtp-submission)).

## Sending only, without a mailbox { #microsoft-send }

If Abgeholt should only send, for example to an accounting app, you need no mailbox for one-time codes.

1. [Register the app](#registrieren).
2. Under **Settings › Forwarding › Sending by e-mail**, choose **Own account** and **Connect with Microsoft**.
3. Enter your address and, under **Your own app at Microsoft**, the client ID.
4. Click **Connect with Microsoft** and confirm the code at Microsoft.

Abgeholt asks only for `SMTP.Send` and `offline_access`, the rights to send and stay connected, not to read your
mailbox.

??? note "Details for the sending account"

    - **Separate from the mailbox:** both can be different Microsoft accounts, and removing one keeps the other.
    - **Server and port** follow the address.
    - **Default sender:** it goes along when you connect; change it afterwards and click **Save**, without connecting again.
    - **Company accounts:** an administrator may have to turn on **Authenticated SMTP** for your mailbox.
    - **No longer valid:** the settings offer **Reconnect**, and deliveries show the same message.
