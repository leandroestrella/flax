import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { BrowserRouter, Link, Routes, Route, useLocation } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { cn } from 'cn'
import { AuthBar } from '@/auth/AuthBar'
import { AuthProvider, useAuth } from '@/auth/AuthProvider'
import { ApplicationsProvider } from '@/api/ApplicationsProvider'
import { ApplicationsPage } from '@/pages/ApplicationsPage'
import { ApplicationDetailPage } from '@/pages/ApplicationDetailPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { GeneratePage } from '@/pages/GeneratePage'
import { GuidedApplicationPage } from '@/pages/GuidedApplicationPage'
import { StatsPage } from '@/pages/StatsPage'
import { ActivityPage } from '@/pages/ActivityPage'
import { LanguageSwitcher } from '@/i18n/LanguageSwitcher'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { AdminSlotContext, SubHeaderContext } from '@/components/subheader'
import { useHideOnScroll } from '@/hooks/useHideOnScroll'

// The About page alone pulls in react-markdown/remark-gfm/rehype-raw (and,
// dynamically, mermaid) to render the README — worth its own chunk rather
// than bundling those into the main entry.
const AboutPage = lazy(() => import('@/pages/AboutPage').then((m) => ({ default: m.AboutPage })))

/**
 * App shell shared with `georgie`/`linkulino`: a sticky header (wordmark, then
 * a language/nav row, then a sign-in row with a slot for a page's write-gated
 * admin action, then a slot for the rest of a page's toolbar) and a sticky
 * footer (portfolio · mascot with hover lightbox · repo), both sliding out of
 * the way on scroll-down and back on scroll-up.
 */
function Layout({ children }: { children: ReactNode }) {
  const { t, i18n } = useTranslation()
  const privacyHref = `https://leandroestrella.com/${i18n.resolvedLanguage === 'it' ? 'privacy-it' : 'privacy'}.html#flax`
  const { status, demo, locked: authLocked } = useAuth()
  const location = useLocation()
  const [slot, setSlot] = useState<HTMLDivElement | null>(null)
  const [adminSlot, setAdminSlot] = useState<HTMLDivElement | null>(null)
  const [avatarHovered, setAvatarHovered] = useState(false)
  const hidden = useHideOnScroll()
  const headerRef = useRef<HTMLElement>(null)
  const [headerHeight, setHeaderHeight] = useState(0)

  // Exposed as a CSS var so a page can anchor its own sticky elements (e.g. a
  // status card title) just below the header, however tall the header's
  // content makes it on a given breakpoint.
  useEffect(() => {
    const el = headerRef.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setHeaderHeight(entry.contentRect.height))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const isAbout = location.pathname === '/about'
  // /about is the rendered README — static, no API call — so it stays reachable
  // even while signed out, unlike the rest of the app.
  const locked = authLocked && !isAbout
  const onSettings = location.pathname === '/settings'
  // /about (what the mascot links to) stays reachable regardless of lock state,
  // so only suppress the hover preview while auth is still resolving.
  const avatarHoverDisabled = status === 'loading'

  return (
    <div
      className="flex min-h-svh flex-col"
      // The header hiding on scroll only translates it — its layout box (and
      // a naive height-only var) stays put, which left a blank gap above any
      // element anchored to `--header-h` once the header slid out of view.
      // Collapsing the var to 0 in step with `hidden` keeps a sticky element
      // tracking the header's actual visible edge instead of its resting one.
      style={{ '--header-h': `${hidden ? 0 : headerHeight}px` } as React.CSSProperties}
    >
      {/* Safe-area insets so the header clears a notch in portrait and a
          rounded corner in landscape. Below 480px of height — a phone in
          landscape — the chrome stops being sticky and scrolls away with the
          content instead of standing on a viewport that has none to spare. */}
      <header
        ref={headerRef}
        className={cn(
          'sticky top-0 z-30 border-b bg-background/90 pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] backdrop-blur transition-transform duration-200 [@media(max-height:480px)]:static',
          hidden && '-translate-y-full',
        )}
      >
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 shrink items-center gap-2.5">
            <Link to="/" className="min-w-0">
              <h1 className="truncate text-lg leading-none font-semibold lowercase tracking-tight sm:text-xl">
                {t('app.name')}
              </h1>
              {/* The tagline is charming but costs a line on a phone. */}
              <p className="hidden truncate text-xs text-muted-foreground sm:block">{t('app.tagline')}</p>
            </Link>
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            {!locked && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link
                    to="/generate"
                    aria-label={t('generate.title')}
                    className={cn('rounded-md p-2 hover:bg-accent', location.pathname === '/generate' && 'bg-accent')}
                  >
                    <span aria-hidden="true" className="text-lg leading-none">
                      ✨
                    </span>
                  </Link>
                </TooltipTrigger>
                <TooltipContent>{t('generate.title')}</TooltipContent>
              </Tooltip>
            )}
            {!locked && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link
                    to="/stats"
                    aria-label={t('stats.title')}
                    className={cn('rounded-md p-2 hover:bg-accent', location.pathname === '/stats' && 'bg-accent')}
                  >
                    <span aria-hidden="true" className="text-lg leading-none">
                      📊
                    </span>
                  </Link>
                </TooltipTrigger>
                <TooltipContent>{t('stats.title')}</TooltipContent>
              </Tooltip>
            )}
            {!locked && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link
                    to="/activity"
                    aria-label={t('activity.title')}
                    className={cn('rounded-md p-2 hover:bg-accent', location.pathname === '/activity' && 'bg-accent')}
                  >
                    <span aria-hidden="true" className="text-lg leading-none">
                      🕘
                    </span>
                  </Link>
                </TooltipTrigger>
                <TooltipContent>{t('activity.title')}</TooltipContent>
              </Tooltip>
            )}
            {!locked && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link
                    to={onSettings ? '/' : '/settings'}
                    aria-label={t('settings.title')}
                    className={cn('rounded-md p-2 hover:bg-accent', onSettings && 'bg-accent')}
                  >
                    <span aria-hidden="true" className="text-lg leading-none">
                      ⚙️
                    </span>
                  </Link>
                </TooltipTrigger>
                <TooltipContent>{t('settings.title')}</TooltipContent>
              </Tooltip>
            )}
            {/* privacy notice for this site, in the visitor's language */}
            <Tooltip>
              <TooltipTrigger asChild>
                <a
                  href={privacyHref}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={t('nav.privacy')}
                  className="rounded-md p-2 hover:bg-accent"
                >
                  <span aria-hidden="true" className="text-lg leading-none">
                    🛡️
                  </span>
                </a>
              </TooltipTrigger>
              <TooltipContent>{t('nav.privacy')}</TooltipContent>
            </Tooltip>
          </div>
        </div>
        {/* Row 2: a page's write-gated admin action (left, e.g. "add application") +
            sign-in/avatar/sign-out (right) — always its own row below the brand row. */}
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 pb-3 sm:px-6">
          <div ref={setAdminSlot} className="flex items-center gap-2" />
          <AuthBar />
        </div>
        {/* Pages portal their sticky toolbar here (see useSubHeaderContainer). */}
        <div ref={setSlot} />
      </header>

      <AdminSlotContext value={adminSlot}>
        <SubHeaderContext value={slot}>
          <main className="flex-1">
            {locked ? (
              <div className="flex flex-1 items-center justify-center py-12">
                <p className="text-sm text-muted-foreground">
                  {status === 'loading' ? t('app.checkingSession') : t('app.locked')}
                </p>
              </div>
            ) : (
              <>
                {/* Signed-out visitors get a working app on invented data, so
                    say so plainly — nothing here should be mistaken for a real
                    application, and nothing typed into it is kept. */}
                {demo && !isAbout && (
                  <p className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-center text-xs text-amber-700 dark:text-amber-400">
                    {t('app.demo')}
                  </p>
                )}
                {children}
              </>
            )}
          </main>
        </SubHeaderContext>
      </AdminSlotContext>

      {/* Footer: the author's portfolio (left), the mascot (center — a hover
          lightbox, suppressed while there's nothing to show behind it), this
          project's source (right). A 3-column grid, not flex justify-between,
          so the mascot sits at the true horizontal center regardless of how
          the two side links' widths compare. Sticky to the viewport bottom,
          mirroring the sticky header, and driven by the same
          useHideOnScroll signal. */}
      <footer
        className={cn(
          'sticky bottom-0 z-30 border-t bg-background/90 pb-[env(safe-area-inset-bottom)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] backdrop-blur transition-transform duration-200 [@media(max-height:480px)]:static',
          hidden && 'translate-y-full',
        )}
      >
        <div className="mx-auto grid w-full max-w-6xl grid-cols-3 items-center px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3 justify-self-start">
            <a
              href="https://www.leandroestrella.com/"
              target="_blank"
              rel="noreferrer"
              aria-label={t('nav.portfolio')}
              title={t('nav.portfolio')}
              className="opacity-70 transition-opacity hover:opacity-100"
            >
              <img
                src="https://www.leandroestrella.com/img/favicon.ico"
                alt=""
                className="size-6 rounded-sm"
              />
            </a>
          </div>
          {/* The mascot's own /about link + hover lightbox (frameless — just the
              image), suppressed via avatarHoverDisabled only while auth is
              still resolving — /about itself stays reachable regardless. */}
          <div className="relative justify-self-center">
            <Link
              to="/about"
              aria-label={t('nav.about')}
              onMouseEnter={() => !avatarHoverDisabled && setAvatarHovered(true)}
              onMouseLeave={() => setAvatarHovered(false)}
            >
              {/* The animation cut down to footer size (see
                  docs/updating-the-mascot.md); the still for visitors who
                  ask for less motion. */}
              <picture>
                <source srcSet="/flax.png" media="(prefers-reduced-motion: reduce)" />
                <img src="/flax-footer.gif" alt="" className="w-8 sm:w-10" />
              </picture>
            </Link>
            {avatarHovered &&
              !avatarHoverDisabled &&
              createPortal(
                <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center">
                  <img src="/flax.gif" alt="" className="w-64 max-w-[80vw] sm:w-80" />
                </div>,
                document.body,
              )}
          </div>
          <a
            href="https://github.com/leandroestrella/flax"
            target="_blank"
            rel="noreferrer"
            aria-label={t('nav.repo')}
            title={t('nav.repo')}
            className="justify-self-end text-muted-foreground opacity-80 transition hover:text-foreground hover:opacity-100"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true" className="size-6 fill-current">
              <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
            </svg>
          </a>
        </div>
      </footer>
    </div>
  )
}

function Content() {
  return (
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
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        {/* Applications load once, above the routes: the list and a detail page
            share one cache, so opening a row costs no round trip. */}
        <ApplicationsProvider>
          <Layout>
            <Content />
          </Layout>
        </ApplicationsProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
