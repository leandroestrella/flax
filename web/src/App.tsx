import { useTranslation } from 'react-i18next'
import { BrowserRouter, Link, Routes, Route, useLocation } from 'react-router-dom'
import { SettingsIcon } from 'lucide-react'
import { hasBackend } from '@/config'
import { AuthBar } from '@/auth/AuthBar'
import { AuthProvider, useAuth } from '@/auth/AuthProvider'
import { ApplicationsPage } from '@/pages/ApplicationsPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { Button } from '@/components/ui/button'

function Content() {
  const { t } = useTranslation()
  const { status, isAuthorized, configured } = useAuth()
  const location = useLocation()

  const locked = hasBackend && configured && (status !== 'signed-in' || !isAuthorized)
  const onSettings = location.pathname === '/settings'

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center justify-between gap-2 border-b border-border/60 p-4">
        <h1 className="text-lg font-semibold">
          <Link to="/" className="rounded-sm outline-none hover:opacity-70 focus-visible:ring-3 focus-visible:ring-ring/50">
            {t('app.name')}
          </Link>
        </h1>
        <div className="flex items-center gap-1">
          {!locked && (
            <Button asChild variant={onSettings ? 'secondary' : 'ghost'} size="icon-sm">
              <Link to={onSettings ? '/' : '/settings'} aria-label={t('settings.title')}>
                <SettingsIcon />
              </Link>
            </Button>
          )}
          <AuthBar />
        </div>
      </header>
      {locked ? (
        <main className="flex flex-1 items-center justify-center">
          <p className="text-sm text-muted-foreground">{t('app.locked')}</p>
        </main>
      ) : (
        <Routes>
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<ApplicationsPage />} />
        </Routes>
      )}
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Content />
      </AuthProvider>
    </BrowserRouter>
  )
}
