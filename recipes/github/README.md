# GitHub

Fetches the invoice (“Download invoice(s)”) for every payment from **Settings › Billing › Payment history** of the
personal account as PDF, the receipt for refunds. Amounts in USD.

- **Sign-in:** in the login window, or automatically with username, password and TOTP secret of the
  authenticator app. If a passkey or GitHub Mobile is the first factor, the recipe switches to the
  authenticator app. Without a TOTP secret, Abgeholt asks for the code. It reads the code of a device
  verification by email from the mailbox under Settings, otherwise it asks for it.
- **Not covered:** billing of organizations (a separate page per organization).

Zuletzt geprüft: 2026-12-01
