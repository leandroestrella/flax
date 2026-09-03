# auth setup

Google sign-in, verified independently by the Apps Script backend against a
`Users` allowlist — see [plan.md §2](../plan.md#auth-precisely) for the
design. Unlike a public catalog, **every** call is gated here, reads
included, since the data includes salary expectations, phone numbers and
cover-letter text (LNDR-68).

## one-time setup

1. **Create the spreadsheet and bind Apps Script to it.** `cd apps-script`,
   `npm install`, `npx clasp login`, then `clasp create --type sheets --title
   "flax"` (or clone an existing bound script's id into `.clasp.json` — see
   `.clasp.example.json`).
2. **Deploy it as a web app**: Apps Script editor → Deploy → New deployment →
   "Web app" → execute as **me**, who has access **anyone**. Run
   `setupUsersTab` once from the editor (creates the `Users` tab, seeds it
   with the deploying account) — click through the OAuth consent screen for
   the spreadsheet + external-request scopes.
3. **Create a Google OAuth client ID** (Google Cloud Console → APIs &
   Services → Credentials → "OAuth client ID" → Web application). Add the
   site's origin (e.g. `https://flax.leandroestrella.com` and
   `http://localhost:5173` for local dev) to Authorized JavaScript origins.
4. **Tell the backend which client ID to accept**: Apps Script → Project
   Settings → Script Properties → add `OAUTH_CLIENT_ID` with the client ID
   from step 3. This is the audience check in `evaluateUser` (`auth.js`) —
   without it every token is rejected.
5. **Edit the `Users` tab** to add every allowed email (`Email`, `Owner`
   columns) — this is the entire access-control list.
6. **Configure the frontend**: copy `web/.env.example` to `web/.env.local`
   and fill in `VITE_API_URL` (the Apps Script `/exec` URL) and
   `VITE_GOOGLE_CLIENT_ID` (the client ID from step 3). Both are safe to
   publish — the client ID is public by design, and every write (and now
   every read) is gated server-side by ID-token verification against the
   `Users` allowlist.
7. For production, add the same two values as GitHub repo secrets
   (`VITE_API_URL`, `VITE_GOOGLE_CLIENT_ID`) — see
   [deployment.md](deployment.md); the deploy workflow refuses to build
   without them.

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
