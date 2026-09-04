import { useTranslation } from 'react-i18next'
import { hasBackend } from '@/config'
import { AuthBar } from '@/auth/AuthBar'
import { AuthProvider, useAuth } from '@/auth/AuthProvider'
import { ApplicationsPage } from '@/pages/ApplicationsPage'

function Content() {
  const { t } = useTranslation()
  const { status, isAuthorized, configured } = useAuth()

  const locked = hasBackend && configured && (status !== 'signed-in' || !isAuthorized)

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center justify-between gap-2 border-b border-border/60 p-4">
        <h1 className="text-lg font-semibold">{t('app.name')}</h1>
        <AuthBar />
      </header>
      {locked ? (
        <main className="flex flex-1 items-center justify-center">
          <p className="text-sm text-muted-foreground">{t('app.locked')}</p>
        </main>
      ) : (
        <ApplicationsPage />
      )}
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
