# Lexware Office

Every invoice is uploaded with `POST https://api.lexware.io/v1/files` and `type=voucher`; it appears in Lexware Office
under **Belege** as unchecked (see the [files endpoint](https://developers.lexware.io/docs/#files-endpoint)).

- **API key:** created at [app.lexware.de/addons/public-api](https://app.lexware.de/addons/public-api). The key has
  the rights of your user; revoke it there when you no longer need it.
- **Limits:** at most 5 MB per file, only pdf, jpg, png and xml; at most 2 requests per second (Abgeholt retries a
  `429` later).
- **No duplicate detection:** Lexware Office creates a new voucher for every upload. **Send existing** or a manual
  resend therefore creates the voucher again.

Last checked: 2026-12-05 (documentation; first test with a real account pending)
