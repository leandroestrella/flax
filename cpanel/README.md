# cPanel file storage

Stores application markdown, generated cover-letter PDFs, and the memory
stores (`profile.json`, `evidence.json`, `voice.md`, CVs), all under a
`private/` folder with a deny-all `.htaccess`, read and written only through
[`files.php`](files.php) after Apps Script has verified the caller.

```
browser (signed-in)  ──▶  Apps Script (verifies ID token)  ──▶  files.php (secret)  ──▶  private/
```

Unlike georgie's `upload-cover.php` — whose covers are meant to be seen and
land in a public `covers/` folder served by direct URL — nothing here is
fetchable by URL. Every read goes back out through `files.php` and is
relayed to the browser by Apps Script. The browser never talks to PHP
directly and never holds the shared secret.

## One-time setup

### 1. Put the endpoint on the host
Copy [`files.php`](files.php) into the **flax docroot** (same folder as the
app's `index.html`), via SSH or FTP. It creates `private/` next to itself
(with its own deny-all `.htaccess`) on first use, but create it by hand
first if you'd rather not rely on that — see below.

### 2. Create `private/` and its `.htaccess`
Via File Manager or SFTP, as a sibling of `files.php`:

```apache
# private/.htaccess — blocks every request under this folder, whatever the
# filename, regardless of Apache version.
<IfModule mod_authz_core.c>
  Require all denied
</IfModule>
<IfModule !mod_authz_core.c>
  Order deny,allow
  Deny from all
</IfModule>
```

(`files.php` writes this same file automatically the first time it creates
`private/`, but don't rely on that alone — confirm it's there.)

### 3. Set the shared secret
Pick a long random string. Set it in **two** places to the same value:

- **On the host** — as the `FLAX_FILES_SECRET` environment variable (cPanel →
  MultiPHP INI / "Environment Variables"), or, if that's awkward, edit the
  `$SECRET = ...` line in `files.php`.
- **In Apps Script** — Project Settings → Script Properties → `FILES_UPLOAD_SECRET`.

### 4. Point Apps Script at the endpoint
Add one more Script Property:

- `FILES_UPLOAD_URL` = `https://<your-host>/files.php`

### 5. Deploy the backend
The `readFile` / `writeFile` / `deleteFile` / `listFiles` actions need to be live:

```bash
cd apps-script
npm run push
npx clasp deploy -i <dev deploymentId>     # then the prod id when going live
```

No re-authorization is needed — these actions use `UrlFetchApp`, which the
token verifier already uses.

## Test it
`curl` a quick round trip (replace the secret and host):

```bash
# write
curl -F action=write -F path=test/hello.txt -F content=$(echo -n 'hi' | base64) \
  -H "X-Upload-Secret: <secret>" https://<your-host>/files.php
# → {"ok":true,"path":"test/hello.txt","bytes":2}

# read it back
curl -F action=read -F path=test/hello.txt \
  -H "X-Upload-Secret: <secret>" https://<your-host>/files.php
# → {"ok":true,"content":"aGk="}

# confirm private/ is actually unreachable by direct URL — expect 403
curl -i https://<your-host>/private/test/hello.txt

# clean up
curl -F action=delete -F path=test/hello.txt \
  -H "X-Upload-Secret: <secret>" https://<your-host>/files.php
```

## Path scheme
Suggested layout under `private/`, kept flat enough to be obvious:

- `applications/<id>.md` — one markdown file per application
- `cover-letters/<id>-<variant>.pdf` — generated cover letter PDFs
- `memory/profile.json`, `memory/evidence.json`, `memory/voice.md` — the
  memory stores from [`plan.md`](../plan.md)
- `cv/<variant>.pdf` — CV variants

## Known traps (already paid for once, in the sibling project `georgie`)

- **No `php_flag` in `.htaccess`.** Under PHP-FPM/CGI (typical on shared
  cPanel hosting), a `php_flag` directive 500s the *entire* folder, not just
  the directive. Deny-all rules are fine; avoid `php_flag`.
- **Cron scripts must live in a subfolder, never the docroot root.** A
  docroot-root PHP script gets intercepted by the per-domain dispatcher and
  returns a bare 500. (Not relevant to `files.php` itself, which is called
  over HTTP, not cron — but relevant if a cron script is ever added here.)
- **Guard cron entry points with `$_SERVER['REQUEST_METHOD']`, not
  `PHP_SAPI === 'cli'`** — cPanel cron may invoke a CGI-flavoured PHP binary
  rather than the CLI SAPI.
- **The shared secret lives on the host and in Apps Script Script
  Properties only** — never in the repo or the client bundle.
- **The FTP deploy already excludes `cpanel/` and `private/`** (see
  `.github/workflows/deployTocPanel.yml`), so a normal deploy never touches
  or deletes anything under this folder.
