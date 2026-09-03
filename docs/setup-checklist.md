# setup checklist

A running list of the steps only you can do — a Google account, a browser,
or a cPanel login I don't have — grouped by the Jira task that introduced
them. Updated as each new task lands; check items off as you go. Everything
here is expanded in more detail in [auth-setup.md](auth-setup.md),
[sheet-setup.md](sheet-setup.md) and [deployment.md](deployment.md).

## unlocked by LNDR-67 (scaffold + deploy pipeline)

- [x] `FTP_SERVER` / `FTP_USERNAME` / `FTP_PASSWORD` repo secrets — already
      present, added via `hammerspace/setup_autodeploy.py`.
- [ ] Point the `flax.leandroestrella.com` subdomain at a cPanel docroot, if
      not already done (the deploy workflow's `server-dir: ./` assumes the
      FTP account root *is* that docroot).

## unlocked by LNDR-68 (google auth) + LNDR-69 (sheets schema)

These block a real end-to-end test of anything built so far — until they're
done, the live site stays empty and `npm run dev` only runs in mock mode.

1. **Create the spreadsheet.** A private Google Sheet — call it "flax" or
   similar. Keep it private; the app never needs it link-shared.
2. **Bind an Apps Script project to it**: open the sheet → Extensions →
   Apps Script. That gives you a script id.
   - [ ] `cd apps-script && npm install && npx clasp login` (interactive —
     opens a browser for you to authorize `clasp` against your Google
     account; I can't do this step, it's tied to your own login).
   - [ ] Put that script id in `apps-script/.clasp.json` (copy
     `.clasp.example.json` and fill it in — this file is gitignored on
     purpose, it's personal to your machine).
   - [ ] `npm run push` to upload `Code.js`, `auth.js`, `applications.js`,
     `appsscript.json`.
3. **Deploy it as a web app**: Apps Script editor → Deploy → New deployment
   → type "Web app" → execute as **me**, who has access **anyone**. Copy the
   resulting `/exec` URL — that's `VITE_API_URL`.
   - [ ] Run `setupUsersTab` once from the editor (creates the `Users`
     allowlist tab, seeds it with your own account). Click through the
     spreadsheet + external-request consent screen when prompted.
   - [ ] Run `setupDataSheets` once from the editor (creates the empty
     `Applications` and `Interviews` tabs with their header row).
4. **Create a Google OAuth client ID**: Google Cloud Console → APIs &
   Services → Credentials → "OAuth client ID" → Web application. Add
   `http://localhost:5173` (local dev) and `https://flax.leandroestrella.com`
   (production) to Authorized JavaScript origins. Copy the client ID —
   that's `VITE_GOOGLE_CLIENT_ID`.
   - [ ] Apps Script → Project Settings → Script Properties → add
     `OAUTH_CLIENT_ID` with that same value (the backend's audience check).
5. **Local dev config**:
   - [ ] `cp web/.env.example web/.env.local` and fill in `VITE_API_URL` /
     `VITE_GOOGLE_CLIENT_ID` from steps 3–4.
6. **Production config** (GitHub → repo Settings → Secrets and variables →
   Actions):
   - [ ] Add `VITE_API_URL` and `VITE_GOOGLE_CLIENT_ID` secrets with the same
     values. The deploy workflow refuses to build without them — this is
     what currently keeps the live site empty on purpose.

Once these are done, tell me and I'll verify sign-in and the CRUD endpoints
against the real sheet (right now everything's only verified against Node
tests and the mock-mode fixtures).

## coming up

- **LNDR-70 (cPanel PHP file API)**: you'll need to place a PHP endpoint on
  the cPanel server by hand (SSH or FTP) and pick a shared secret, the same
  way georgie's `upload-cover.php` works — I'll give you the exact file and
  the steps when that task starts.
- **doc migration**: I'll need read access to whatever google doc currently
  holds your application history (share it with view access, or export it
  to a format I can read) — flag it when we get there.
- **anthropic api key** (for AI generation, later): create one at
  [console.anthropic.com](https://console.anthropic.com/), then add it as an
  Apps Script Script Property (never in the repo or the client bundle).
