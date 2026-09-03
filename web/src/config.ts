/**
 * Public runtime configuration for the Flax SPA.
 *
 * Everything here is safe to commit and ship in the client bundle:
 *  - the Apps Script `/exec` URL is a public web-app endpoint (writes are
 *    still gated server-side by Google ID-token verification), and
 *  - a Google OAuth *client ID* is public by design (it is not a secret).
 *
 * Values are read from Vite env vars (`VITE_*`) when present. The fallbacks
 * below are empty on purpose: with no `VITE_API_URL`, the app runs entirely
 * in mock mode against in-memory fixtures (see `api/mock.ts`).
 */
export const config = {
  /** Apps Script web-app endpoint, e.g. https://script.google.com/macros/s/<id>/exec */
  apiUrl: import.meta.env.VITE_API_URL ?? '',

  /** Google OAuth 2.0 Web client ID used by Google Identity Services sign-in. */
  googleClientId: import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '',
} as const

/** True when the SPA has a backend URL to talk to (otherwise it runs on mock data). */
export const hasBackend = config.apiUrl.length > 0
