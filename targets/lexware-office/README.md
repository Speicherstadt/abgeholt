# Lexware Office

Every invoice is uploaded with `POST https://api.lexware.io/v1/files` and `type=voucher`; it appears in Lexware Office
under **Belege** as unchecked (see the [files endpoint](https://developers.lexware.io/docs/#files-endpoint)).

- **API key:** created at [app.lexware.de/addons/public-api](https://app.lexware.de/addons/public-api). The key has
  the rights of your user; revoke it there when you no longer need it.
- **Limits:** at most 5 MB per file, only pdf, jpg, png and xml; at most 2 requests per second (Abgeholt retries a
  `429` later).
- **Duplicates by checksum:** Lexware Office calculates a checksum of every uploaded file; for an identical file it
  returns the existing file and voucher and discards the upload
  ([upload a file](https://developers.lexware.io/docs/#files-endpoint-upload-a-file)). **Send existing** or a manual
  resend therefore creates no second voucher; only a file with different content becomes a new one.

Last checked: 2026-12-06 (documentation; first test with a real account pending)
