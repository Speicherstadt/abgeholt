# Setapp

Receipts for your Setapp membership as PDF.

Fetches the receipts of the Setapp membership from **Purchases › Setapp Membership › Receipts**. Setapp bills
through Paddle: every receipt is a Paddle invoice page, which the recipe prints as PDF. Amounts in the account
currency (often USD).

- **Sign-in:** Setapp signs in through MacPaw ID (`id.macpaw.com`), either in the login window or automatically with
  the email address in **User name or e-mail** and one of two entries in **Password**:
  - your MacPaw ID password, or
  - the word `code`: MacPaw ID then sends a one-time code from `support@macpaw.com`. Abgeholt reads it from the
    mailbox under Settings, otherwise it asks for it.

  Do not leave **Password** empty: Abgeholt then does not start the automatic login
  ([#143](https://github.com/Speicherstadt/abgeholt/issues/143)). If your account in Abgeholt still has a made-up
  password, as this page used to recommend, replace it: otherwise, if your MacPaw ID has a
  password, every automatic login starts with a failed attempt at MacPaw ID.

  If MacPaw ID rejects the password or does not offer one, the recipe uses a code. The recipe skips the offer to add
  a passkey. It does not accept new MacPaw terms of use and does not solve a captcha: in both cases, log in in the
  login window. Accounts that sign in with Google, Apple or a passkey also use the login window (not checked yet,
  [#144](https://github.com/Speicherstadt/abgeholt/issues/144)).

Last checked: 2027-01-01
