# setup checklist

A running list of the steps only you can do — a Google account, a browser,
or a cPanel login I don't have. Grouped by what each step unlocks. Updated
as new pieces land; check items off as you go. Everything here is expanded
in more detail in [auth-setup.md](auth-setup.md), [sheet-setup.md](sheet-setup.md)
and [deployment.md](deployment.md).

## deploy pipeline

- [x] `FTP_SERVER` / `FTP_USERNAME` / `FTP_PASSWORD` repo secrets — already
      present, added via `hammerspace/setup_autodeploy.py`.
- [ ] Point the `flax.leandroestrella.com` subdomain at a cPanel docroot, if
      not already done (the deploy workflow's `server-dir: ./` assumes the
      FTP account root *is* that docroot).

## google sheet + auth

These block a real end-to-end test of anything built so far — until they're
done, the live site stays empty and `npm run dev` only runs in mock mode.

1. **Create the spreadsheet.** A private Google Sheet — call it "flax" or
   similar. Keep it private; the app never needs it link-shared.
2. **Bind an Apps Script project to it.** Either open the sheet →
   Extensions → Apps Script, or bind one from the CLI:
   ```bash
   cd apps-script && npm install
   npx clasp login                                    # once per machine
   npx clasp create --title "flax" --parentId "<spreadsheet id>"
   npm run push                                       # uploads Code.js, auth.js, applications.js, appsscript.json
   ```
   `clasp create` writes the script id into `apps-script/.clasp.json`, which
   is gitignored on purpose — it's personal to your machine. Copy it to
   `.clasp.dev.json` so `npm run use:dev` / `npm run target` work.
3. **Deploy it as a web app**: `npm run deploy` (or the editor: Deploy → New
   deployment → "Web app"). Access and identity come from `appsscript.json`'s
   `webapp` block — execute as the deploying user, reachable by anyone. The
   `/exec` URL for the deployment is `VITE_API_URL`:
   `https://script.google.com/macros/s/<deployment id>/exec`.
   - [ ] **Authorize the script once, in a browser** — this cannot be done
     from the CLI. Open the editor (`npx clasp open`), pick `setupUsersTab`
     in the function dropdown, hit Run, and click through the consent screen
     (including "Advanced → Go to flax (unsafe)", since the script is
     unverified — that's expected for a personal script). Until this is
     done, the deployed web app answers anonymous requests with a Google
     "authorization required" 403, even for the public `health` action.
   - [ ] Run `setupDataSheets` once too (creates the empty `Applications`
     and `Interviews` tabs with their header row).
   - [ ] Confirm Deploy → Manage deployments shows **Who has access:
     Anyone** for the deployment you're pointing the app at.
4. **Create a Google OAuth client ID** — the fiddliest step;
   [auth-setup.md §3](auth-setup.md#3-create-the-oauth-client-id) walks
   through it in full, including what each field means and what the failure
   modes look like. In short:
   - [ ] Configure the consent screen (Google Auth Platform → Branding).
     While it's in **Testing**, only listed test users can sign in at all —
     add yourself, or publish the app. Publishing needs no Google review
     here: flax only asks for `openid`/`email`/`profile`, all non-sensitive.
   - [ ] Credentials → Create credentials → OAuth client ID → **Web
     application**. Authorized JavaScript origins:
     `http://localhost:5173` and `https://flax.leandroestrella.com` —
     scheme + host + port only, no trailing slash. Leave Authorized
     redirect URIs empty (Identity Services uses `postMessage`, not
     redirects).
   - [ ] Copy the client ID (`…apps.googleusercontent.com`) — that's
     `VITE_GOOGLE_CLIENT_ID`. Ignore the client secret; flax never uses it.
   - [ ] Apps Script → Project Settings → Script properties → add
     `OAUTH_CLIENT_ID` with that same value (the backend's audience check).
     If the two strings differ, sign-in fails with `token audience mismatch`.
5. **Local dev config**:
   - [ ] `cp web/.env.example web/.env.local` and fill in `VITE_API_URL` /
     `VITE_GOOGLE_CLIENT_ID` from steps 3–4.
   - [ ] Add every allowed email to the `Users` tab (`Email`, `Owner`
     columns) — an account that signs in but isn't listed gets
     `not on the allowlist`.
6. **Production config** (GitHub → repo Settings → Secrets and variables →
   Actions):
   - [ ] Add `VITE_API_URL` and `VITE_GOOGLE_CLIENT_ID` secrets with the same
     values. The deploy workflow refuses to build without them — this is
     what currently keeps the live site empty on purpose.

Once these are done, tell me and I'll verify sign-in and the CRUD endpoints
against the real sheet (right now everything's only verified against Node
tests and the mock-mode fixtures).

## cPanel file storage

The code landed in LNDR-70 (`cpanel/files.php`, wired into Apps Script), but
placing it on the actual host and wiring the secret is manual — full walkthrough
in [cpanel/README.md](../cpanel/README.md), condensed here:

- [ ] Copy `cpanel/files.php` into the flax docroot (SSH or FTP) — same
      folder as `index.html`.
- [ ] Create `private/` next to it with a deny-all `.htaccess` (the exact
      contents are in `cpanel/README.md#2-create-private-and-its-htaccess`;
      `files.php` also writes this itself on first use, but confirm it's
      there rather than relying on that alone).
- [ ] Pick a long random secret. Set it as the `FLAX_FILES_SECRET`
      environment variable on the host (cPanel → MultiPHP INI → Environment
      Variables), or edit the `$SECRET` line in `files.php` directly.
- [ ] Apps Script → Project Settings → Script properties → add
      `FILES_UPLOAD_SECRET` (same value) and `FILES_UPLOAD_URL`
      (`https://<your-host>/files.php`).
- [ ] Redeploy the backend so the new `readFile`/`writeFile`/`deleteFile`/
      `listFiles` actions go live: `cd apps-script && npm run push && npx
      clasp deploy -i <deployment id>`.
- [ ] Smoke-test with the `curl` round trip in `cpanel/README.md` (write →
      read → confirm `private/<path>` 403s over plain HTTP → delete).

## coming up

- **application history migration**: I'll need read access to whatever
  document currently holds your application history (share it with view
  access, or export it to a format I can read) — flag it when we get there.
- **anthropic api key** (for AI generation, later): create one at
  [console.anthropic.com](https://console.anthropic.com/), then add it as an
  Apps Script Script Property (never in the repo or the client bundle).
