/**
 * The SPA's wiring to its backend: the client everything in `api/client.ts`
 * goes through, and who is signed in. With no backend configured there is no
 * client, and the app runs on the fixtures in `api/mock.ts`.
 */
import { createAuth } from '@lndrstrll/pomuku-auth'
import { createClient } from '@lndrstrll/pomuku-data'
import { config, hasBackend } from '@/config'
import i18n, { LANGUAGES } from '@/i18n'

/** These wait on another host or on an AI model, which alone can take tens of seconds. */
const SLOW = /\/(drafting|postings|files)(\/\w+)?$/
const SLOW_TIMEOUT_MS = 120_000

const patientFetch: typeof fetch = (input, init) =>
  fetch(input, SLOW.test(String(input)) ? { ...init, signal: AbortSignal.timeout(SLOW_TIMEOUT_MS) } : init)

const client = createClient({
  baseUrl: hasBackend ? config.apiUrl : 'https://demo.invalid',
  app: 'flax',
  fetch: patientFetch,
  // Everything here is private, so no copy of it is left on the device.
  storage: null,
  cacheMs: 0,
})

/** The backend's client; null when the app runs on its fixtures alone. */
export const real = hasBackend ? client : null

export const auth = createAuth({
  client,
  app: 'flax',
  demo: hasBackend ? undefined : { name: 'you', role: 'member' },
  onLanguage: openIn,
})

/** Opens the app in the account's language, unless a `?lng=` link asked for another. */
function openIn(language: string): void {
  if (!LANGUAGES.some((l) => l.code === language) || new URLSearchParams(globalThis.location?.search ?? '').has('lng')) return
  if (language !== i18n.resolvedLanguage) void i18n.changeLanguage(language)
}

/** Runs when someone who was signed in, or trying to, no longer is: the app is back on its sample data. */
export function onVisitor(listener: () => void): void {
  let visitor = auth.getState().status === 'anonymous'
  auth.subscribe(() => {
    const now = auth.getState().status === 'anonymous'
    if (now && !visitor) listener()
    visitor = now
  })
}

/** Tells the backend someone opened the app, so it looks at the spreadsheet if its last look is a few minutes old. */
export function visit(): void {
  real?.visit()
}

// Earlier versions kept Google's own ID token on the device. Don't leave it lying around.
try {
  localStorage.removeItem('flax.idToken')
} catch {
  // storage blocked, or none: there was nothing to remove
}
