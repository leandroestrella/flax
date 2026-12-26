> The daily backup cron lives in its own subfolder — see
> [`backup/README.md`](backup/README.md).

# cPanel file storage

Stores application markdown, generated cover-letter PDFs, and the memory
stores (`profile.json`, `evidence.json`, `voice.md`, CVs), all under a
`private/` folder with a deny-all `.htaccess`, read and written only through
[`files.php`](files.php) after the backend has verified the caller.

```
browser (signed-in)  ──▶  backend (verifies the session)  ──▶  files.php (secret)  ──▶  private/
```

Unlike georgie's `upload-cover.php` — whose covers are meant to be seen and
land in a public `covers/` folder served by direct URL — nothing here is
fetchable by URL. Every read goes back out through `files.php` and is
relayed to the browser by the backend. The browser never talks to PHP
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
- **In the backend** — as the worker's `FILES_SECRET`: from `server/`,
  `npx wrangler secret put FILES_SECRET -c wrangler.local.jsonc`, which asks
  for the value.

Both sides must hold the *exact same string* — that's the whole trust
boundary between the backend and `files.php`; there's no separate signup or
account to create for it.

### 4. Point the backend at the endpoint
`FILES_URL` in the worker's settings file is the public URL of the file you
uploaded in step 1, `https://<the flax subdomain>/files.php`. Deploy the
worker again after changing it. A development instance that shares the host
sets `FILES_FOLDER` to `dev`, which keeps all it writes under `private/dev/`.

## Test it
Once `files.php` and `private/.htaccess` are live on the host, this round trip
shows both work, and what a healthy response looks like:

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
  memory stores (see [docs/memory-stores.md](../docs/memory-stores.md))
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
- **The shared secret lives on the host and in the worker's
  secrets only** — never in the repo or the client bundle.
- **The FTP deploy already excludes `cpanel/` and `private/`** (see
  `.github/workflows/deployTocPanel.yml`), so a normal deploy never touches
  or deletes anything under this folder.
