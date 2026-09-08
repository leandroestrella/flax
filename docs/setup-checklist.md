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

The code has landed (`cpanel/files.php`, wired into Apps Script) and the
backend is already redeployed with the new actions live. What's left needs
a cPanel login, so it's on you — full step-by-step in
[cpanel/README.md](../cpanel/README.md#one-time-setup), condensed here:

- [ ] Copy `cpanel/files.php` into the flax docroot (SSH, SFTP, or File
      Manager) — same folder as `index.html`.
- [ ] Upload the committed [`cpanel/private/.htaccess`](../cpanel/private/.htaccess)
      as a sibling of `files.php` (i.e. upload the whole `private/` folder).
      Confirm a plain browser request to `https://<your-host>/private/anything`
      comes back `403 Forbidden` before storing anything real behind it.
- [ ] Generate a secret: `openssl rand -hex 32` in any terminal. Set it as
      the `FLAX_FILES_SECRET` environment variable on the host (cPanel →
      MultiPHP INI → Environment Variables), or edit the `$SECRET` line in
      `files.php` directly before uploading.
- [ ] Apps Script → Project Settings → Script properties → add
      `FILES_UPLOAD_SECRET` (the *same* value you just generated) and
      `FILES_UPLOAD_URL` (`https://<your-host>/files.php` — the URL of the
      file you just uploaded, not something to look up elsewhere).
- [ ] Tell me once all of the above is live and I'll run the `curl` smoke
      test from `cpanel/README.md#test-it` myself (write → read → confirm
      `private/<path>` 403s → confirm a missing secret is rejected →
      delete → confirm the delete stuck) and report back.

## memory stores

No new setup here — `profile.json`, `evidence.json`, `voice.md` and the
`cv_*.md` files reuse the cPanel file storage above (same secret, same
endpoint, just a new `memory/` path inside `private/`). See
[memory-stores.md](memory-stores.md) for what each file holds.

What's on you is the actual content, since none of it can be filled in for
you — open **Settings** (gear icon, top right) once signed in and fill in:

- [ ] **Profile** — contact block, citizenships, EU work rights, notice
      period, education, certifications, language levels, salary ranges,
      links.
- [ ] **Evidence** — your real proof points (one-liner, paragraph, metrics,
      tags). Past applications likely already have approved italian/spanish
      phrasing worth pasting in as overrides rather than re-writing.
- [ ] **Voice** — your existing tone/style ruleset, pasted in verbatim.
- [ ] **CVs** — plain-text extractions of the english/italian/spanish CVs
      (copy-paste from the source document is fine; formatting doesn't
      matter, the model just needs the real content).

## ai generation (optional)

Nothing here is required — the app's manual mode (copy a prompt into
whatever assistant you already have, paste the reply back) needs no key at
all. If you want automatic drafting instead, pick **one**:

- [ ] **gemini** (free, no billing account): a key from
  [aistudio.google.com](https://aistudio.google.com), set as `GEMINI_API_KEY`
  in Apps Script → Project Settings → Script properties.
- [ ] **anthropic** (paid, billed per token): a key from
  [console.anthropic.com](https://console.anthropic.com), set as
  `ANTHROPIC_API_KEY` the same way — separate from a claude.ai subscription,
  which grants no API access.

See [ai-generation.md](ai-generation.md) for the tradeoffs between the three
routes and what each Script Property does.

## spreadsheet backup (optional)

A daily cron on the cPanel host, exporting the spreadsheet and the private
file store — see [cpanel/backup/README.md](../cpanel/backup/README.md) for
the service account setup and the cron entry. Skippable if you're fine
relying on Google's own spreadsheet version history instead.
