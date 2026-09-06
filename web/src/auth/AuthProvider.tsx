import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { config, hasBackend } from '@/config'
import { fetchMe, setIdTokenProvider } from '@/api/client'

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
  /** Whether Google sign-in is configured (a client ID is present). */
  configured: boolean
  /** Whether the GIS library has loaded and initialized. */
  googleReady: boolean
  error: string | null
  /** Triggers the Google account chooser / One Tap. */
  signIn: () => void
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
  const [status, setStatus] = useState<AuthStatus>(hasBackend && configured ? 'loading' : 'anonymous')
  const [user, setUser] = useState<AuthUser | null>(null)
  const [isAuthorized, setIsAuthorized] = useState(false)
  const [owner, setOwner] = useState('')
  const [googleReady, setGoogleReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const tokenRef = useRef<string | null>(null)
  /** True while a stored token is being re-validated, to keep GIS from racing it. */
  const restoringRef = useRef(false)

  // Reads and writes carry the current ID token; register the provider once.
  useEffect(() => {
    setIdTokenProvider(() => tokenRef.current)
  }, [])

  /**
   * `restored` marks a token replayed from a previous visit rather than one the
   * user just consented to. The distinction only matters when re-validation
   * fails: an interactive sign-in that fails deserves a visible error, while a
   * stale stored token should quietly drop back to signed-out.
   */
  const handleCredential = useCallback(async (credential: string, restored = false) => {
    tokenRef.current = credential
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
        setStatus('anonymous')
      } else {
        setError(String(err))
        setStatus('signed-in')
      }
    } finally {
      restoringRef.current = false
    }
  }, [])

  // Mock mode: no sign-in, treat local dev as authorized.
  useEffect(() => {
    if (hasBackend) return
    setUser({ email: 'dev@local', name: 'dev', picture: '' })
    setIsAuthorized(true)
    setOwner('leandro')
    setStatus('signed-in')
  }, [])

  // Backend mode: load + initialize Google Identity Services.
  useEffect(() => {
    if (!hasBackend || !configured) return
    let cancelled = false

    // Restore a still-valid session from a previous tab/visit, so a refresh
    // or a fresh tab doesn't sign the user back out.
    const stored = localStorage.getItem(TOKEN_STORAGE_KEY)
    if (stored && !tokenUnusable(stored)) {
      restoringRef.current = true
      void handleCredential(stored, true)
    } else if (stored) {
      localStorage.removeItem(TOKEN_STORAGE_KEY)
    }

    loadGsi()
      .then(() => {
        if (cancelled || !window.google) return
        window.google.accounts.id.initialize({
          client_id: config.googleClientId,
          callback: (resp) => void handleCredential(resp.credential),
          auto_select: false,
          cancel_on_tap_outside: true,
        })
        setGoogleReady(true)
        // A restore that already landed (or is in flight) leaves a token
        // behind; don't undo it by flipping back to anonymous underneath it.
        if (!restoringRef.current && !tokenRef.current) setStatus('anonymous')
      })
      .catch((err) => {
        setError(String(err))
        if (!restoringRef.current && !tokenRef.current) setStatus('anonymous')
      })
    return () => {
      cancelled = true
    }
  }, [configured, handleCredential])

  // Backstop: `status` gates the app behind a loading state, so any restore
  // path that doesn't resolve (backend unreachable, GIS script wedged) must
  // not leave the user stuck there indefinitely.
  useEffect(() => {
    if (status !== 'loading') return
    const id = setTimeout(() => {
      restoringRef.current = false
      setStatus('anonymous')
    }, 50_000)
    return () => clearTimeout(id)
  }, [status])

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
    setStatus('anonymous')
  }, [])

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
      owner,
      configured,
      googleReady,
      error,
      signIn,
      signOut,
      renderButton,
    }),
    [status, user, isAuthorized, owner, configured, googleReady, error, signIn, signOut, renderButton],
  )

  return <AuthContext value={value}>{children}</AuthContext>
}

/** Access the auth state. Must be used within an {@link AuthProvider}. */
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider')
  return ctx
}
