# deployment

work happens on `develop`; merging to `master` triggers
[`.github/workflows/deployTocPanel.yml`](../.github/workflows/deployTocPanel.yml),
which builds `web/` and ftp-deploys `web/dist/` to the flax subdomain docroot
on cpanel.

## one-time setup

1. **repo secrets** (Settings → Secrets and variables → Actions):
   - `VITE_API_URL` — the Apps Script `/exec` url (set once the backend from
     the auth/API step exists; the workflow fails the build if this is empty,
     so a mock-mode build never ships to production)
   - `VITE_GOOGLE_CLIENT_ID` — the Google OAuth web client id
   - `FTP_SERVER`, `FTP_USERNAME`, `FTP_PASSWORD` — cpanel ftp credentials
2. **subdomain**: point `flax.leandroestrella.com` at a docroot on cpanel;
   `server-dir: ./` in the workflow assumes the ftp account root *is* that
   docroot — adjust if the ftp account covers more than one subdomain.
3. **`web/public/.htaccess`** ships with every build (SPA rewrite fallback +
   security headers) — no manual step needed.

## what the workflow does *not* touch

`cpanel/` PHP endpoints and the `private/` file-storage folder are placed on
the server by hand, not deployed by this workflow — the `exclude` list in
the FTP step exists specifically so the sync never deletes them (see
[cpanel/README.md](../cpanel/README.md)). The same is true of the daily
backup cron — see [cpanel/backup/README.md](../cpanel/backup/README.md).

## known traps

- browsers can't preflight `application/json` against Apps Script — writes go
  as `text/plain` with a JSON string body, parsed manually server-side.
- no `php_flag` in `.htaccess` under PHP-FPM/CGI — it 500s the whole folder.
- cron-invoked PHP must sit in a subfolder, never the docroot root, or the
  per-domain dispatcher intercepts it and returns a bare 500.
