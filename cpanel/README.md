> The daily backup cron lives in its own subfolder — see
> [`backup/README.md`](backup/README.md).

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
app's `index.html`), via SSH, SFTP, or cPanel's File Manager. It creates
`private/` next to itself (with its own deny-all `.htaccess`) on first use,
but create it by hand first if you'd rather not rely on that — see below.

### 2. Create `private/` and its `.htaccess`
A ready-made copy is committed at [`private/.htaccess`](private/.htaccess) —
upload that whole `private/` folder (or just the one file, then create the
folder yourself) as a sibling of `files.php` on the host, via File Manager
or SFTP. Its contents:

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
`private/`, but don't rely on that alone — confirm it's there, and that a
plain browser request to `https://<your-host>/private/<anything>` comes
back `403 Forbidden`, before storing anything real behind it.)

### 3. Generate and set the shared secret
Pick a long random string — 32 bytes of randomness, hex-encoded, is plenty.
Generate one from a terminal:

```bash
openssl rand -hex 32
```

(No `openssl`? `python3 -c "import secrets; print(secrets.token_hex(32))"`
works the same way. Either prints a 64-character hex string — copy it once,
you'll paste it into two places below.)

Set that value in **two** places:

- **On the host** — as the `FLAX_FILES_SECRET` environment variable (cPanel →
  MultiPHP INI / "Environment Variables"), or, if that's awkward, edit the
  `$SECRET = ...` line in `files.php` directly before uploading it.
- **In Apps Script** — Project Settings → Script Properties → add a property
  named `FILES_UPLOAD_SECRET` with that same value. (Open the Apps Script
  editor with `cd apps-script && npx clasp open`, or from the bound
  spreadsheet: Extensions → Apps Script → the gear icon → Script Properties.)

Both sides must hold the *exact same string* — that's the whole trust
boundary between Apps Script and `files.php`; there's no separate signup or
account to create for it.

### 4. Point Apps Script at the endpoint
Add one more Script Property alongside `FILES_UPLOAD_SECRET`, in the same
place (Project Settings → Script Properties):

- `FILES_UPLOAD_URL` = the public URL of the file you uploaded in step 1 —
  i.e. `https://<the flax subdomain>/files.php` (the same host `flax`
  deploys to; see [../docs/deployment.md](../docs/deployment.md) for what
  that subdomain is). There's nothing to "get" from a dashboard — it's just
  the URL you'd type into a browser to reach the file you just uploaded.

### 5. Redeploy the backend
The new `readFile` / `writeFile` / `deleteFile` / `listFiles` actions need a
fresh deployment before the live web app will answer to them — Claude can
run this for you once `files.js`/`Code.js` changes land and clasp is
authenticated locally:

```bash
cd apps-script
npm run push                                # uploads the .js sources
npx clasp deployments                       # find the deployment id VITE_API_URL points at
npx clasp deploy -i <that deployment id>    # publishes a new version to the SAME /exec url
```

Pinning `-i <deployment id>` is what matters — it publishes a new version
under the *existing* deployment so `VITE_API_URL` never changes; omitting
`-i` creates a brand new deployment with a different URL instead. No
re-authorization is needed — these actions use `UrlFetchApp`, which the
token verifier already uses.

## Test it
Once `files.php` and `private/.htaccess` are live on the host and the two
Script Properties are set, Claude can run this smoke test directly — just
share the host URL if it isn't already documented, no need to run it
yourself. It's the same round trip either way; here's exactly what each
step checks and what a healthy response looks like:

```bash
# 1. write a throwaway file — expect {"ok":true,"path":"test/hello.txt","bytes":2}
curl -F action=write -F path=test/hello.txt -F content=$(echo -n 'hi' | base64) \
  -H "X-Upload-Secret: <secret>" https://<your-host>/files.php

# 2. read it back — expect {"ok":true,"content":"aGk="} ("aGk=" is base64 for "hi")
curl -F action=read -F path=test/hello.txt \
  -H "X-Upload-Secret: <secret>" https://<your-host>/files.php

# 3. confirm private/ is actually unreachable by direct URL — expect HTTP/1.1 403 Forbidden
curl -i https://<your-host>/private/test/hello.txt

# 4. confirm the secret check actually gates access — expect {"ok":false,"error":"bad secret"}
curl -F action=read -F path=test/hello.txt https://<your-host>/files.php

# 5. clean up — expect {"ok":true}
curl -F action=delete -F path=test/hello.txt \
  -H "X-Upload-Secret: <secret>" https://<your-host>/files.php

# 6. confirm it's actually gone — expect {"ok":false,"error":"not found"}
curl -F action=read -F path=test/hello.txt \
  -H "X-Upload-Secret: <secret>" https://<your-host>/files.php
```

All six passing means: the secret gate works, writes/reads/deletes round
-trip correctly, and `private/` is unreachable by direct URL — the whole
security model this endpoint depends on.

## Path scheme
Suggested layout under `private/`, kept flat enough to be obvious:

- `applications/<id>.md` — one markdown file per application
- `cover-letters/<id>-<variant>.md` — the editable body of a cover letter
  (`<variant>` is a language: `en`/`it`/`es`); `cover-letters/<id>-<variant>.pdf`
  — the same letter, assembled with its language's boilerplate and rendered
  to PDF (see `lib/coverLetter.ts`)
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
