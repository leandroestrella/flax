/**
 * Typed API client for the Flax backend.
 *
 * Two modes:
 *  - **backend mode** (a `VITE_API_URL` is configured): reads via GET, writes
 *    via POST to the Apps Script web app. Every call — reads included, unlike
 *    a public catalog — carries the signed-in user's Google ID token, since
 *    an application pipeline holds salary expectations, phone numbers and
 *    cover-letter text (see `apps-script/Code.js`'s `requireUser_`).
 *  - **mock mode** (no backend): serves in-memory fixtures so the whole UI
 *    works offline, and `fetchMe` reports a fake signed-in identity.
 */
import { config, hasBackend } from '@/config'

/** Shape of every backend JSON response. */
type ApiEnvelope<T> = ({ ok: true } & T) | { ok: false; error: string }

/** Raised when the backend returns `{ ok: false }` or the request fails. */
export class ApiError extends Error {}

/** Supplies the current signed-in ID token; wired up by AuthProvider. */
let getIdToken: () => string | null = () => null

/** Registers the provider used to obtain the ID token for reads and writes. */
export function setIdTokenProvider(provider: () => string | null): void {
  getIdToken = provider
}

/** The caller's identity + allowlist status, as reported by the backend. */
export interface Me {
  authorized: boolean
  email: string
  owner: string
  reason: string
}

/**
 * Reports the signed-in caller's authorization status. In mock mode there is
 * no real sign-in, so this reports a fake authorized identity instead.
 */
export async function fetchMe(): Promise<Me> {
  if (!hasBackend) return { authorized: true, email: 'dev@local', owner: 'leandro', reason: '' }
  return post<Me>({ action: 'me' })
}

// ---------------------------------------------------------------------------
// HTTP transport (backend mode)
// ---------------------------------------------------------------------------

const FETCH_TIMEOUT_MS = 45_000

// Reads (GET, with the token as an `idToken` query param) land alongside the
// applications/interviews endpoints in the Sheets + Apps Script API step.

async function post<T>(body: Record<string, unknown>): Promise<T> {
  const token = getIdToken()
  const payload = token ? { ...body, idToken: token } : body
  try {
    // text/plain avoids a CORS preflight, which Apps Script web apps can't answer.
    const res = await fetch(config.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
    return unwrap<T>(await res.json())
  } catch (err) {
    if (err instanceof ApiError) throw err
    throw new ApiError(`Network error contacting the backend: ${String(err)}`)
  }
}

function unwrap<T>(envelope: ApiEnvelope<T>): T {
  if (!envelope.ok) throw new ApiError(envelope.error)
  return envelope
}
