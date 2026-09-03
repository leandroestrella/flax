/**
 * Typed API client for the Flax backend — placeholder.
 *
 * Real endpoints land with the Sheets + Apps Script API step. The eventual
 * shape mirrors georgie's `web/src/api/client.ts`: two modes chosen via
 * `hasBackend` from `@/config` — backend mode (GET reads, `text/plain` POST
 * writes to dodge the Apps Script CORS-preflight gap) and mock mode (in-memory
 * fixtures from `./mock`).
 */
export {}
