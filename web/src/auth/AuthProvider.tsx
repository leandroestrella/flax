import type { ReactNode } from 'react'
import { AuthProvider as SessionProvider, useAuth as useSession, type AuthValue as SessionValue } from '@lndrstrll/pomuku-auth'
import { auth } from '@/backend'
import { config, hasBackend } from '@/config'

/**
 * Who is using the app. The sign-in itself lives in pomuku's auth package:
 * Google vouches for a person once, the backend trades Google's ID token for a
 * session, and the next visit opens signed in at once. Google's script loads
 * only when someone clicks "sign in".
 *
 * Nothing here is public, so a visitor gets the app on invented data (`demo`),
 * and someone Google knows but the `Users` tab doesn't gets no page at all
 * (`locked`). The API client decides by the same state which data answers.
 */
interface AuthValue extends SessionValue {
  /** Looking at the sample data for want of a sign-in. Never true without a backend: that is local development. */
  demo: boolean
  /** Nothing may be shown: a sign-in is being checked, or its account isn't on the list. */
  locked: boolean
}

export function AuthProvider({ children }: { children: ReactNode }) {
  return <SessionProvider auth={auth} googleClientId={hasBackend ? config.googleClientId : undefined}>{children}</SessionProvider>
}

export function useAuth(): AuthValue {
  const session = useSession()
  const demo = hasBackend && session.status === 'anonymous'
  return { ...session, demo, locked: !demo && !session.authorized }
}
