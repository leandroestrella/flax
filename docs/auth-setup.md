# auth setup

Google sign-in, verified independently by the Apps Script backend against a
`Users` allowlist. Unlike a public catalog, **every** call is gated here,
reads included, since the data includes salary expectations, phone numbers
and cover-letter text.

Two identities are involved, and confusing them is the usual source of pain:

- **The script's own authorization** — you, granting the Apps Script project
  permission to touch your spreadsheet and make outbound requests. Happens
  once, in a browser, and cannot be scripted.
- **The OAuth client ID** — what the *browser* uses to mint an ID token for
  whoever is signing in, and what the backend checks that token was minted
  for. A public value, no secret involved.

## 1. bind the script to a spreadsheet

Create a private Google Sheet first — it never needs to be link-shared. Then
either bind from the sheet (Extensions → Apps Script) or from the CLI:

```bash
cd apps-script && npm install
npx clasp login                                    # once per machine
npx clasp create --title "flax" --parentId "<spreadsheet id>"
npm run push                                       # Code.js, auth.js, applications.js, appsscript.json
npm run deploy                                     # creates a versioned web-app deployment
```

The spreadsheet id is the long string in its URL between `/d/` and `/edit`.
`clasp create` writes `apps-script/.clasp.json` — gitignored on purpose,
since the script id is personal to your instance. Copy it to
`.clasp.dev.json` so `npm run use:dev` / `npm run target` work.

Identity and access for the web app come from `appsscript.json`'s `webapp`
block (execute as the deploying user, reachable by anyone), not from flags.
The `/exec` URL is `https://script.google.com/macros/s/<deployment id>/exec`
— that's your `VITE_API_URL`. `npm run deploy` prints the deployment id;
`npx clasp deployments` lists them again later.

**Pin that id before deploying again.** A bare `clasp deploy` — which is all
`npm run deploy` runs on this first call — creates a new deployment each
time it's invoked with no id to target; run it a second time and you get a
second, separate `/exec` url while the first one silently stops receiving
updates. Add the printed id to `.clasp.json` as `"deploymentId"` right after
this first deploy, and every `npm run deploy` after that targets it
explicitly instead:
```json
{"scriptId": "...", "rootDir": ".", "parentId": ["..."], "deploymentId": "<the id npm run deploy just printed>"}
```

## 2. authorize the script (browser only)

**This step cannot be done from the CLI**, and skipping it makes everything
else look broken: an unauthorized web app answers even the public `health`
action with a Google "authorization required" 403, so the app can't reach
its own backend at all.

1. `npx clasp open` (or open the script from the sheet's Extensions menu).
2. Pick `setupUsersTab` in the function dropdown and hit **Run**.
3. Work through the consent screen. A personal script is unverified, so
   Google interstitials it — choose **Advanced → Go to flax (unsafe)**. That
   warning is about Google not having reviewed *your own* script; it is
   expected here.
4. Approve the two scopes it asks for: spreadsheets (to read/write the tabs)
   and external requests (to call Google's tokeninfo endpoint).
5. Run `setupDataSheets` once too — it creates the empty `Applications` and
   `Interviews` tabs with their header rows.
6. Confirm Deploy → Manage deployments shows **Who has access: Anyone** for
   the deployment you're pointing the app at.

Sanity check from a terminal — this must return JSON, not HTML:

```bash
curl -sL "<your /exec url>?action=health"
# → {"ok":true,"service":"flax","version":"..."}
```

## 3. create the OAuth client ID

This is what the sign-in button uses. It lives in Google Cloud Console and is
independent of the Apps Script project — the backend never calls the client,
it only compares the `aud` claim on an incoming token against the client ID
string, so the two do not need to share a Cloud project.

### 3a. configure the consent screen first

A client ID can't be created until the project has a consent screen (recent
consoles call this **Google Auth Platform → Branding**). Fill in an app name,
your own address for both user support and developer contact, and pick user
type **External** unless the account is on a Workspace domain whose users are
the only ones signing in.

**Publishing status matters.** While the app sits in **Testing**, only
accounts explicitly listed under Audience → Test users can sign in at all —
everyone else is rejected before your allowlist is ever consulted. Two ways
out, both fine:

- add yourself (and anyone else in the `Users` tab) as a test user, or
- hit **Publish app** to move it to "In production".

Publishing does *not* trigger a Google verification review here: flax only
requests `openid`, `email` and `profile`, which are non-sensitive scopes.
The review requirement kicks in for sensitive/restricted scopes, which this
app never asks for.

### 3b. create the client

Credentials → **Create credentials → OAuth client ID** → application type
**Web application**. What goes where:

| field | value |
| --- | --- |
| Authorized JavaScript origins | `http://localhost:5173` (vite dev) and `https://flax.leandroestrella.com` (production) |
| Authorized redirect URIs | leave empty |

Details that bite:

- An origin is **scheme + host + port only**. No path, no trailing slash —
  `http://localhost:5173`, never `http://localhost:5173/`.
- `http://localhost` is allowed as an exception to the HTTPS rule; every
  other origin must be `https://`.
- The redirect-URI field stays empty on purpose. Google Identity Services
  returns the credential to the page via `postMessage`, not a redirect, so
  the origins list is the only thing that gates it.
- Every origin you'll ever serve from needs its own entry, including a
  different dev port if you change vite's.
- Origin changes can take a few minutes to propagate before sign-in stops
  erroring.

Copy the **Client ID** (it ends in `.apps.googleusercontent.com`). A client
secret is also issued — flax never uses it. This is a public client; the
secret must not go into the repo, the bundle, or a script property.

### 3c. wire the client ID into both sides

Both sides must hold the *same* string, or the audience check fails closed:

- **Backend** — Apps Script → Project Settings → Script properties → add
  `OAUTH_CLIENT_ID`. This is what `evaluateUser` in `auth.js` compares each
  token's `aud` against. With no property set, every token is rejected.
- **Frontend** — `cp web/.env.example web/.env.local`, then fill in
  `VITE_GOOGLE_CLIENT_ID` (this client ID) and `VITE_API_URL` (the `/exec`
  URL from step 1).

Both values are safe to publish — an OAuth client ID is public by design,
and the `/exec` endpoint is gated server-side on every call. For production
they go in as GitHub repo secrets under the same names; see
[deployment.md](deployment.md), where the deploy workflow refuses to build
without them.

## 4. fill in the allowlist

Edit the `Users` tab (created in step 2) — `Email` and `Owner` columns. This
is the entire access-control list: an account that signs in successfully but
isn't listed here gets a `not on the allowlist` rejection. Emails are matched
case-insensitively.

## how a call gets verified

```mermaid
%%{init: {'theme': 'dark'}}%%
flowchart LR
    B[browser: google sign-in] -->|idToken| GAS[apps script]
    GAS -->|verify signature + expiry, cached ~2min| G[oauth2.googleapis.com/tokeninfo]
    GAS -->|check aud + email_verified + allowlist| SHEET[(Users tab)]
    SHEET -->|authorized| DATA[serve/write the request]
    SHEET -->|not authorized| REJECT[throw / ok:false]
```

Reads pass the token as an `idToken` query param (`GET` has no body); writes
carry it in the JSON POST body. `verifyIdToken_` caches Google's response for
~2 minutes so a page firing several reads back-to-back doesn't round-trip to
`tokeninfo` once per request.

## troubleshooting

The backend's rejection reasons come straight from `evaluateUser` in
`apps-script/auth.js` and surface in the UI under the signed-in email.

| symptom | cause | fix |
| --- | --- | --- |
| HTML 403 "authorization required" instead of JSON, even for `health` | the script was never authorized | step 2 — run a function from the editor and click through consent |
| browser console: `origin_mismatch`, or "The given origin is not allowed for the given client ID" | the page's origin isn't in Authorized JavaScript origins, or the change hasn't propagated | add the exact origin (no trailing slash), wait a few minutes |
| sign-in button never appears | `VITE_GOOGLE_CLIENT_ID` is empty — the header shows the "sign-in not configured" hint instead | set it in `web/.env.local` and restart vite |
| `server missing OAUTH_CLIENT_ID` | the script property isn't set | step 3c, backend half |
| `token audience mismatch` | the script property and `VITE_GOOGLE_CLIENT_ID` are different client IDs | make both the same string |
| `not on the allowlist` | signed in fine, but the email has no `Users` row | step 4 |
| `email not verified` | the Google account's email isn't verified | verify it with Google, or sign in with another account |
| `invalid or expired token` | the ID token expired (~1h) or was rejected by tokeninfo | sign out and back in |
| sign-in blocked for an account that should work | consent screen still in **Testing** and the account isn't a test user | add it as a test user, or publish the app (step 3a) |
| `Missing sheet tab: Applications` | `setupDataSheets` was never run | step 2, item 5 |
