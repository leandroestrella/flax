import { lazy, Suspense, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Route, Routes, useLocation } from 'react-router-dom'
import { AuthBar } from '@lndrstrll/pomuku-auth'
import { AppShell, cn, FooterMascot, LanguageSwitcher, Mascot, NavGlyph, useHideOnScroll } from '@lndrstrll/pomuku-ui'
import { useAuth } from '@/auth/AuthProvider'
import { ApplicationsPage } from '@/pages/ApplicationsPage'
import { ApplicationDetailPage } from '@/pages/ApplicationDetailPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { GeneratePage } from '@/pages/GeneratePage'
import { GuidedApplicationPage } from '@/pages/GuidedApplicationPage'
import { StatsPage } from '@/pages/StatsPage'
import { ActivityPage } from '@/pages/ActivityPage'

// The About page alone pulls in react-markdown/remark-gfm/rehype-raw (and,
// dynamically, mermaid) to render the README — worth its own chunk rather
// than bundling those into the main entry.
const AboutPage = lazy(() => import('@/pages/AboutPage').then((m) => ({ default: m.AboutPage })))

/**
 * Where the header's lower edge is, as `--header-h`, for a page to anchor its
 * own sticky elements to (the list's status titles). The header only slides
 * out of view while scrolling down, its box stays put, so the value drops to 0
 * with it.
 */
function useHeaderEdge(): CSSProperties {
  const hidden = useHideOnScroll()
  const [height, setHeight] = useState(0)
  useEffect(() => {
    const header = document.querySelector('header')
    if (!header) return
    const observer = new ResizeObserver(() => setHeight(header.offsetHeight))
    observer.observe(header)
    return () => observer.disconnect()
  }, [])
  return { '--header-h': `${hidden ? 0 : height}px` } as CSSProperties
}

/**
 * The page every route is laid out on: pomuku's shell, a sticky header (the
 * wordmark and the nav glyphs, then a row with the page's main action and the
 * sign-in control, then the page's own toolbar) over the page, and a sticky
 * footer. This only says what goes in each place.
 */
function Layout({ children }: { children: ReactNode }) {
  const { t, i18n } = useTranslation()
  const privacyHref = `https://leandroestrella.com/${i18n.resolvedLanguage === 'it' ? 'privacy-it' : 'privacy'}.html#flax`
  const { status, demo, locked: accountLocked } = useAuth()
  const { pathname } = useLocation()
  const headerEdge = useHeaderEdge()

  // /about is the rendered README, with nothing private in it: always open.
  const isAbout = pathname === '/about'
  const locked = accountLocked && !isAbout
  const here = (path: string) => cn(pathname === path && 'bg-accent')

  return (
    <AppShell
      brand={
        <Link to="/" className="min-w-0">
          <h1 className="truncate text-lg leading-none font-semibold tracking-tight lowercase sm:text-xl">{t('app.name')}</h1>
          {/* The tagline is charming but costs a line on a phone. */}
          <p className="text-muted-foreground hidden truncate text-xs sm:block">{t('app.tagline')}</p>
        </Link>
      }
      nav={
        <>
          <LanguageSwitcher />
          {!locked && (
            <>
              <NavGlyph label={t('generate.title')}><Link to="/generate" className={here('/generate')}>✨</Link></NavGlyph>
              <NavGlyph label={t('stats.title')}><Link to="/stats" className={here('/stats')}>📊</Link></NavGlyph>
              <NavGlyph label={t('activity.title')}><Link to="/activity" className={here('/activity')}>🕘</Link></NavGlyph>
              <NavGlyph label={t('settings.title')}><Link to="/settings" className={here('/settings')}>⚙️</Link></NavGlyph>
            </>
          )}
          {/* privacy notice for this site, in the visitor's language */}
          <NavGlyph label={t('nav.privacy')}><a href={privacyHref} target="_blank" rel="noreferrer">🛡️</a></NavGlyph>
        </>
      }
      account={<AuthBar />}
      footer={{
        left: (
          <a
            href="https://www.leandroestrella.com/"
            target="_blank"
            rel="noreferrer"
            aria-label={t('nav.portfolio')}
            title={t('nav.portfolio')}
            className="opacity-70 transition-opacity hover:opacity-100"
          >
            <img src="https://www.leandroestrella.com/favicon.ico" alt="" className="size-6 rounded-sm" />
          </a>
        ),
        center: (
          <FooterMascot label={t('nav.about')} quiet={status === 'loading'}>
            <Link to="/about"><Mascot footer className="w-8 sm:w-10" /></Link>
          </FooterMascot>
        ),
        right: (
          <a
            href="https://github.com/leandroestrella/flax"
            target="_blank"
            rel="noreferrer"
            aria-label={t('nav.repo')}
            title={t('nav.repo')}
            className="text-muted-foreground hover:text-foreground opacity-80 transition hover:opacity-100"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true" className="size-6 fill-current">
              <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
            </svg>
          </a>
        ),
      }}
    >
      <div style={headerEdge}>
        {locked ? (
          <p className="text-muted-foreground py-12 text-center text-sm">
            {status === 'loading' ? t('app.checkingSession') : t('app.locked')}
          </p>
        ) : (
          <>
            {/* Signed-out visitors get a working app on invented data, so say
                so plainly — nothing here should be mistaken for a real
                application, and nothing typed into it is kept. */}
            {demo && !isAbout && (
              <p className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-center text-xs text-amber-700 dark:text-amber-400">
                {t('app.demo')}
              </p>
            )}
            {children}
          </>
        )}
      </div>
    </AppShell>
  )
}

export default function App() {
  return (
    <Layout>
      <Suspense fallback={null}>
        <Routes>
          <Route path="/applications/guided" element={<GuidedApplicationPage />} />
          <Route path="/applications/:id" element={<ApplicationDetailPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/generate" element={<GeneratePage />} />
          <Route path="/stats" element={<StatsPage />} />
          <Route path="/activity" element={<ActivityPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="*" element={<ApplicationsPage />} />
        </Routes>
      </Suspense>
    </Layout>
  )
}
