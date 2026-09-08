# backup cron

A daily cPanel cron job that pulls a full copy of the spreadsheet (every
tab, as one `.xlsx`) and zips the `private/` file-storage folder (application
markdown, generated cover-letter PDFs, the memory stores), keeping the last
N days of each. Ported from georgie's own `cpanel/backup/run-backup.php`
almost verbatim — the zip of `private/` is the one addition, since georgie
has no equivalent folder.

```
cron (daily)  ──▶  run-backup.php  ──▶  Google Drive API (service account)  ──▶  private/backups/sheet/
                                    └──▶  zip of ../private/                ──▶  private/backups/files/
```

Everything this script touches (its config and its output) lives under
[`private/`](private/), which ships with its own deny-all `.htaccess` — none
of it is ever reachable by direct URL, same as the app's own
[`../private/`](../private/) used by `files.php`.

## Why pull, not push

Apps Script never pushes the backup itself: an inbound WAF on this hosting
403s every request that originates from Google's servers, with no
configurable exception. So the direction is reversed — this script, running
on the cPanel host, reaches out to Google instead.

## Why a service account, not the app's OAuth

The app's own Google OAuth client is in "testing" mode (no Google verification
review), and a testing-mode refresh token expires after 7 days — an
unattended daily cron built on it would quietly start failing about a week
after being set up. A service account's key doesn't expire that way.

## One-time setup

### 1. Create the service account and its key
In the same Google Cloud project the app's OAuth client lives in
(console.cloud.google.com):

1. **APIs & Services → Library** — enable the **Google Drive API** (used for
   `files.export`, which is what turns the whole spreadsheet into one
   `.xlsx`; the Sheets API alone doesn't offer a single-call full export).
2. **IAM & Admin → Service Accounts → Create service account** — any name,
   e.g. `flax-backup`. No project-level role is needed; access is granted
   directly on the spreadsheet in the next step instead.
3. Open the new service account → **Keys → Add key → Create new key → JSON**.
   This downloads a `.json` file — it's the only copy of the private key
   Google gives you, so keep it somewhere safe. Two fields from it,
   `client_email` and `private_key`, go into the config below.

### 2. Share the spreadsheet with it
Open the flax spreadsheet → **Share** → paste the service account's
`client_email` (looks like `flax-backup@<project>.iam.gserviceaccount.com`)
→ **Viewer** is enough, since this only ever reads.

### 3. Put the script on the host
Copy [`run-backup.php`](run-backup.php) into a **`backup/` subfolder** of the
flax docroot — never the docroot root itself (a cron-invoked script there
gets intercepted by cPanel's per-domain dispatcher and returns a bare 500).

### 4. Create `private/` and its config
A ready-made deny-all `.htaccess` is committed at
[`private/.htaccess`](private/.htaccess) — upload that `private/` folder as
a sibling of `run-backup.php` on the host.

Copy [`flax-backup-config.example.php`](flax-backup-config.example.php) to
`private/flax-backup-config.php` **on the host** (this file is git-ignored —
it never belongs in the repo) and fill in:

- `spreadsheet_id` — the id segment in the spreadsheet's URL, between `/d/`
  and `/edit`.
- `service_account.client_email` / `service_account.private_key` — copied
  verbatim from the JSON key downloaded in step 1 (the private key's `\n`
  escapes carry over fine as a PHP double-quoted string, which is the format
  the example uses).
- `retention` — how many daily backups to keep, for the sheet export and the
  files zip each. Defaults to 30 if omitted.

Confirm a plain browser request to
`https://<your-host>/backup/private/flax-backup-config.php` comes back
`403 Forbidden` before anything real is in it.

### 5. Set up the cron job
cPanel → **Cron Jobs** → Add New Cron Job:

- **Common Settings**: Once Per Day (or your own schedule)
- **Command**:
  ```
  /usr/bin/php /home/<cpanel-user>/<path-to-docroot>/backup/run-backup.php
  ```
  (the exact PHP binary path varies by host — cPanel's cron editor usually
  offers a picker, or check `which php` over SSH)

No URL, no wget/curl — cron invokes the script directly, which is exactly
what the `$_SERVER['REQUEST_METHOD']` guard at the top of `run-backup.php`
expects: that superglobal is only ever populated for a real HTTP request, so
its absence is what lets a genuine cron/CLI run through regardless of which
PHP binary flavour cPanel used to invoke it.

## Test it
Once everything above is in place, this can be run once by hand over SSH to
confirm it before waiting for the first scheduled run:

```bash
php /home/<cpanel-user>/<path-to-docroot>/backup/run-backup.php
```

Expect two lines like:
```
sheet backup written: .../private/backups/sheet/backup-2026-09-08.xlsx (48213 bytes)
files backup written: .../private/backups/files/backup-files-2026-09-08.zip
done.
```

and a non-zero exit code with a message on stderr if either half failed
(check `service_account.client_email` has Viewer access on the spreadsheet,
and that the Drive API is enabled on the project, if the sheet backup fails).
