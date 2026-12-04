# Google

Fetches from the **Google payments center** (pay.google.com › Activity) every transaction for which Google offers
an **invoice showing VAT**, as PDF: for example Google One with Gemini (Google AI Pro, Ultra),
storage, Google Play and the Google Store.

- **Sign-in:** in the login window with your Google account (with second factor). Automatic login is not
  built in: Google blocks automated sign-ins.
- **Without invoice:** transactions for which Google offers no invoice (for example some purchases from third-party
  providers) are skipped by the recipe; the log states how many.
- **Refunded:** refunded purchases come along, the title ends in “(erstattet)” (refunded).
- Every transaction is opened briefly to check it; a first fetch covering one year therefore takes a few minutes.

Zuletzt geprüft: 2026-12-01
