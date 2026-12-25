# auth setup

Google sign-in, checked by the backend against the `Users` tab. Unlike a
public catalog, **every** call is gated here, reads included, since the data
includes salary expectations, phone numbers and cover-letter text. Signed
out, the app runs on invented data and asks the backend for nothing.

## 1. create the OAuth client ID

This is what the sign-in button uses, and what the backend checks each sign-in
was made for. It lives in Google Cloud Console and is a public value.

### the consent screen first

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

### then the client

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
secret must not go into the repo or the bundle.

## 2. the same client ID on both sides

- **Backend** — `GOOGLE_CLIENT_ID` in the worker's settings file (see
  [server/README.md](../server/README.md#deploy-your-own)), with the app's
  addresses in `ALLOWED_ORIGINS`.
- **Web app** — `cp web/.env.example web/.env.local`, then fill in
  `VITE_GOOGLE_CLIENT_ID` (this client ID) and `VITE_API_URL` (the worker's
  address). For production they are GitHub repo secrets under the same names;
  see [deployment.md](deployment.md).

Both must hold the *same* string, or every sign-in is refused.

## 3. fill in the allowlist

Add a row to the `Users` tab for everyone who may use the app, then sync. An
account that signs in but isn't there is told so and sees no page. `ADMIN_EMAILS`
in the worker's settings lets the first person in before any sync.

## how it works

```mermaid
%%{init: {'theme': 'dark'}}%%
flowchart LR
    B[browser: google sign-in] -->|google's id token, once| API[backend]
    API -->|verify signature, audience, expiry| G[google's public keys]
    API -->|on the Users list?| DB[(database)]
    API -->|a session of its own| B
    B -->|session, with every request| API
```

Google vouches for a person once; from then on the browser carries a session
the backend made, kept on the device so the next visit opens signed in. Signing
out ends it on both sides. Taking someone off the `Users` tab locks them out
from the next sync. Google's script loads only when someone clicks "sign in".

## troubleshooting

| symptom | cause | fix |
| --- | --- | --- |
| browser console: `origin_mismatch`, or "The given origin is not allowed for the given client ID" | the page's origin isn't in Authorized JavaScript origins, or the change hasn't propagated | add the exact origin (no trailing slash), wait a few minutes |
| the header says "sign-in not configured yet" | `VITE_GOOGLE_CLIENT_ID` is empty | set it in `web/.env.local` and restart vite |
| sign-in fails right after Google's window closes | the two client IDs differ, or the page's origin isn't in the worker's `ALLOWED_ORIGINS` | make them match; add the origin and redeploy the worker |
| signed in, but still asked to "sign in with an allowlisted google account" | the email has no `Users` row, or the sheet hasn't synced since it was added | step 3 |
| sign-in blocked for an account that should work | consent screen still in **Testing** and the account isn't a test user | add it as a test user, or publish the app |
