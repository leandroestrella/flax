# cPanel file storage

Placeholder. This folder will hold the PHP endpoints that store application
markdown files, generated cover-letter PDFs, and the memory stores (see
[plan.md §3–4](../plan.md)), all under a `private/` folder outside the docroot
reach, with deny-all access and files served back through PHP after Apps
Script has verified the caller.

```
browser (signed-in)  ──▶  Apps Script (verifies ID token)  ──▶  cpanel PHP (shared secret)  ──▶  private/
```

The browser never talks to PHP directly and never holds the shared secret —
Apps Script does, after verifying the signed-in user against the `Users` sheet.

## Known traps (already paid for once, in the sibling project `georgie`)

- **No `php_flag` in `.htaccess`.** Under PHP-FPM/CGI (typical on shared
  cPanel hosting), a `php_flag` directive 500s the *entire* folder, not just
  the directive. Deny-all rules are fine; avoid `php_flag`.
- **Cron scripts must live in a subfolder, never the docroot root.** A
  docroot-root PHP script gets intercepted by the per-domain dispatcher and
  returns a bare 500.
- **Guard cron entry points with `$_SERVER['REQUEST_METHOD']`, not
  `PHP_SAPI === 'cli'`** — cPanel cron may invoke a CGI-flavoured PHP binary
  rather than the CLI SAPI.
- **The shared secret lives on the host and in Apps Script Script
  Properties only** — never in the repo or the client bundle.

Endpoints, their setup steps, and a `docs/` write-up land with the PHP file
API step.
