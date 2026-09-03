import { useTranslation } from 'react-i18next'
import { hasBackend } from '@/config'
import { AuthBar } from '@/auth/AuthBar'
import { AuthProvider, useAuth } from '@/auth/AuthProvider'

function Content() {
  const { t } = useTranslation()
  const { status, isAuthorized, configured } = useAuth()

  const locked = hasBackend && configured && (status !== 'signed-in' || !isAuthorized)

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center justify-end gap-2 p-4">
        <AuthBar />
      </header>
      <main className="flex flex-1 items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-semibold">{t('app.name')}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {locked
              ? 'sign in with an allowlisted google account to continue'
              : hasBackend
                ? 'connected'
                : 'mock mode — no VITE_API_URL configured'}
          </p>
        </div>
      </main>
    </div>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <Content />
    </AuthProvider>
  )
}
