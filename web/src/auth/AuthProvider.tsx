import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { config, hasBackend } from '@/config'
import { fetchMe, setDemoMode, setIdTokenProvider } from '@/api/client'

/** The signed-in person's public profile (decoded from the Google ID token). */
export interface AuthUser {
  email: string
  name: string
  picture: string
}

type AuthStatus = 'loading' | 'anonymous' | 'signed-in'

export interface AuthContextValue {
  status: AuthStatus
  user: AuthUser | null
  /** True when the backend confirmed this user is on the `Users` allowlist. */
  isAuthorized: boolean
  /** Owner label mapped from the user's email (e.g. `leandro`). */
  owner: string
  /**
   * Signed out, but looking at the sample data rather than a locked door.
   * Never true without a backend: that is already mock mode for local dev,
   * and badging it "demo" would be noise.
   */
  demo: boolean
  /** Whether writes are allowed — a signed-in allowlisted user, local dev, or the demo (where they land in memory and vanish on reload). */
  canWrite: boolean
  /**
   * True when the app has nothing it may show and must ask for a sign-in:
   * a real backend, sign-in configured, no demo, and either still resolving
   * or signed in without being on the allowlist.
   */
  locked: boolean
  /** Whether Google sign-in is configured (a client ID is present). */
  configured: boolean
  /** Whether the GIS library has loaded and initialized. */
  googleReady: boolean
  /** Whether the GIS library is being loaded after a "sign in" click. */
  googleLoading: boolean
  error: string | null
  /** Triggers the Google account chooser / One Tap. */
  signIn: () => void
  /** Loads Google sign-in on demand (never on page load, see LNDR-154). */
  startSignIn: () => void
  signOut: () => void
  /** Renders the official Google button into the given element. */
  renderButton: (el: HTMLElement | null) => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

const GSI_SRC = 'https://accounts.google.com/gsi/client'
const TOKEN_STORAGE_KEY = 'flax.idToken'

/** Decodes the payload of a JWT (no verification — display only). */
function decodeJwt(token: string): Record<string, unknown> {
  const part = token.split('.')[1] ?? ''
  const base64 = part.replace(/-/g, '+').replace(/_/g, '/')
  const json = decodeURIComponent(
    atob(base64)
      .split('')
      .map((ch) => '%' + ch.charCodeAt(0).toString(16).padStart(2, '0'))
      .join(''),
  )
  return JSON.parse(json)
}

/**
 * Whether a stored token is unusable. Treats "expires in the next minute" as
 * already expired, so we don't restore a session only for the very next
 * request to be rejected mid-flight.
 */
function tokenUnusable(token: string): boolean {
  try {
    const exp = Number(decodeJwt(token).exp ?? 0)
    return !exp || exp * 1000 <= Date.now() + 60_000
  } catch {
    return true
  }
}

/** Loads the GIS client script once; resolves when `window.google` is ready. */
function loadGsi(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.id) return resolve()
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GSI_SRC}"]`)
    if (existing) {
      existing.addEventListener('load', () => resolve())
      existing.addEventListener('error', () => reject(new Error('failed to load Google sign-in')))
      return
    }
    const script = document.createElement('script')
    script.src = GSI_SRC
    script.async = true
    script.defer = true
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('failed to load Google sign-in'))
    document.head.appendChild(script)
  })
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const configured = config.googleClientId.length > 0
  const [status, setStatus] = useState<AuthStatus>(() => {
    if (!hasBackend || !configured) return 'anonymous'
    // A still-valid stored token is re-validated by the effect below.
    const stored = localStorage.getItem(TOKEN_STORAGE_KEY)
    if (stored && !tokenUnusable(stored)) return 'loading'
    if (stored) localStorage.removeItem(TOKEN_STORAGE_KEY)
    // No session to restore: open straight into the demo. The API client has
    // to be switched to the fixtures here, during the first render, not in
    // an effect: child effects (the data providers' first fetch) run before
    // this component's, so anything later would let that fetch hit the real
    // backend. setDemoMode is idempotent, so React re-running this
    // initializer in development is harmless.
    setDemoMode(true)
    return 'anonymous'
  })
  const [user, setUser] = useState<AuthUser | null>(null)
  const [isAuthorized, setIsAuthorized] = useState(false)
  const [owner, setOwner] = useState('')
  const [googleReady, setGoogleReady] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const tokenRef = useRef<string | null>(null)
  /** Set once GIS loading has started, so repeated clicks don't reload it. */
  const gsiStartedRef = useRef(false)
  /** True while a stored token is being re-validated, to keep GIS from racing it. */
  const restoringRef = useRef(false)

  // Reads and writes carry the current ID token; register the provider once.
  useEffect(() => {
    setIdTokenProvider(() => tokenRef.current)
  }, [])

  /**
   * Drop to the signed-out demo, flipping the API client to the fixtures in
   * the same breath. The `demo` effect below cannot be relied on for that
   * part: child effects run before parent ones, so the page mounted by this
   * very status change fires its first fetch first — and with the demo off
   * and no token, that request hits the real backend unauthenticated and
   * fails.
   */
  const enterDemo = useCallback(() => {
    setDemoMode(true)
    setStatus('anonymous')
  }, [])

  /**
   * `restored` marks a token replayed from a previous visit rather than one the
   * user just consented to. The distinction only matters when re-validation
   * fails: an interactive sign-in that fails deserves a visible error, while a
   * stale stored token should quietly drop back to signed-out.
   */
  const handleCredential = useCallback(async (credential: string, restored = false) => {
    tokenRef.current = credential
    // Leave the demo BEFORE asking the backend who we are: while the demo is
    // on, fetchMe answers from the fixtures and its canned reply says
    // "authorized", which would wrongly admit a real, non-allowlisted user.
    // This is a security bug, not a cosmetic one.
    setDemoMode(false)
    try {
      const claims = decodeJwt(credential)
      setUser({
        email: String(claims.email ?? ''),
        name: String(claims.name ?? claims.email ?? ''),
        picture: String(claims.picture ?? ''),
      })
      const me = await fetchMe()
      setIsAuthorized(me.authorized)
      setOwner(me.owner)
      setStatus('signed-in')
      if (!me.authorized) setError(`Signed in, but not on the allowlist (${me.reason}).`)
      else setError(null)
      // Only worth replaying a token the backend actually accepted.
      if (me.authorized) localStorage.setItem(TOKEN_STORAGE_KEY, credential)
      else localStorage.removeItem(TOKEN_STORAGE_KEY)
    } catch (err) {
      if (restored) {
        // Revoked, expired server-side, or the backend is unreachable. Showing
        // a locked door here would be wrong — the visitor never asked to sign
        // in on this load. Bin the token and fall through to signed-out.
        tokenRef.current = null
        localStorage.removeItem(TOKEN_STORAGE_KEY)
        setUser(null)
        setError(null)
        enterDemo()
      } else {
        setError(String(err))
        setStatus('signed-in')
      }
    } finally {
      restoringRef.current = false
    }
  }, [enterDemo])

  // Mock mode: no sign-in, treat local dev as authorized.
  useEffect(() => {
    if (hasBackend) return
    setUser({ email: 'dev@local', name: 'dev', picture: '' })
    setIsAuthorized(true)
    setOwner('leandro')
    setStatus('signed-in')
  }, [])

  // Backend mode: re-validate a stored session (the initializer above already
  // opened the demo when there is none). Google Identity Services is
  // deliberately NOT loaded here: google.accounts.id.initialize() writes
  // Google's g_state cookie and every load of the script contacts Google, for
  // visitors who never sign in. It waits until someone asks to (startSignIn
  // below, LNDR-154). Restoring only needs the stored token and the backend.
  useEffect(() => {
    if (!hasBackend || !configured) return
    const stored = localStorage.getItem(TOKEN_STORAGE_KEY)
    if (!stored || tokenUnusable(stored)) return
    restoringRef.current = true
    void handleCredential(stored, true)
  }, [configured, handleCredential])

  /**
   * Loads and initializes Google Identity Services on demand, the first time
   * a visitor clicks "sign in". Once it's ready, AuthBar swaps its plain
   * button for the official Google one.
   */
  const startSignIn = useCallback(() => {
    if (gsiStartedRef.current) return
    gsiStartedRef.current = true
    setGoogleLoading(true)
    loadGsi()
      .then(() => {
        if (!window.google) throw new Error('failed to load Google sign-in')
        window.google.accounts.id.initialize({
          client_id: config.googleClientId,
          callback: (resp) => void handleCredential(resp.credential),
          auto_select: false,
          cancel_on_tap_outside: true,
        })
        setGoogleReady(true)
      })
      .catch((err) => {
        // Let the visitor try again.
        gsiStartedRef.current = false
        setError(String(err))
      })
      .finally(() => setGoogleLoading(false))
  }, [handleCredential])

  // Backstop: `status` gates the app behind a loading state, so any restore
  // path that doesn't resolve (backend unreachable, GIS script wedged) must
  // not leave the user stuck there indefinitely.
  useEffect(() => {
    if (status !== 'loading') return
    const id = setTimeout(() => {
      restoringRef.current = false
      enterDemo()
    }, 50_000)
    return () => clearTimeout(id)
  }, [status, enterDemo])

  const demo = hasBackend && status === 'anonymous'
  const canWrite = demo || !configured || (status === 'signed-in' && isAuthorized)
  const locked = hasBackend && configured && !demo && (status !== 'signed-in' || !isAuthorized)

  // Keep the API client in step, so reads and writes go to the fixtures for
  // exactly as long as the UI is showing the demo.
  useEffect(() => {
    setDemoMode(demo)
  }, [demo])

  const signIn = useCallback(() => {
    window.google?.accounts.id.prompt()
  }, [])

  const signOut = useCallback(() => {
    tokenRef.current = null
    localStorage.removeItem(TOKEN_STORAGE_KEY)
    window.google?.accounts.id.disableAutoSelect()
    setUser(null)
    setIsAuthorized(false)
    setOwner('')
    setError(null)
    enterDemo()
  }, [enterDemo])

  const renderButton = useCallback((el: HTMLElement | null) => {
    if (el && window.google) {
      el.innerHTML = ''
      window.google.accounts.id.renderButton(el, { theme: 'outline', size: 'medium', shape: 'pill' })
    }
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      isAuthorized,
      demo,
      canWrite,
      locked,
      owner,
      configured,
      googleReady,
      googleLoading,
      error,
      signIn,
      startSignIn,
      signOut,
      renderButton,
    }),
    [status, user, isAuthorized, demo, canWrite, locked, owner, configured, googleReady, googleLoading, error, signIn, startSignIn, signOut, renderButton],
  )

  return <AuthContext value={value}>{children}</AuthContext>
}

/** Access the auth state. Must be used within an {@link AuthProvider}. */
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider')
  return ctx
}
