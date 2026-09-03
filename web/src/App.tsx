import { useTranslation } from 'react-i18next'
import { hasBackend } from '@/config'

export default function App() {
  const { t } = useTranslation()

  return (
    <div className="flex min-h-screen items-center justify-center bg-background text-foreground">
      <div className="text-center">
        <h1 className="text-2xl font-semibold">{t('app.name')}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {hasBackend ? 'connected' : 'mock mode — no VITE_API_URL configured'}
        </p>
      </div>
    </div>
  )
}
