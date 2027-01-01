# Setapp

Receipts for your Setapp membership as PDF.

Fetches the receipts of the Setapp membership from **Purchases › Setapp Membership › Receipts**. Setapp bills
through Paddle: every receipt is a Paddle invoice page, which the recipe prints as PDF. Amounts in the account
currency (often USD).

- **Sign-in:** Setapp signs in through MacPaw ID (`id.macpaw.com`). Choose the method at the account:
  - **Password:** your email address and your MacPaw ID password. If your MacPaw ID has no password, MacPaw ID sends a
    code right away, and the recipe uses it.
  - **Code by e-mail:** only your email address. MacPaw ID sends a one-time code from `support@macpaw.com`. Abgeholt
    reads it from the mailbox under Settings, otherwise it asks for it.
  - **Google, Apple, Passkey:** only in the login window (not checked yet,
    [#144](https://github.com/Speicherstadt/abgeholt/issues/144)).

  If MacPaw ID rejects the password, the fetch fails and says so; the recipe does not switch to a code by itself. An
  account with the word `code` as its password, as this page used to recommend, still signs in with a code.

  The recipe skips the offer to add a passkey. It does not accept new MacPaw terms of use and does not solve a
  captcha: in both cases, log in in the login window.

Last checked: 2027-01-01
