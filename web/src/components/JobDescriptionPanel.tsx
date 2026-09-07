/**
 * The job posting itself, embedded beside the record.
 *
 * An iframe rather than a scrape: the posting is somebody else's page, its
 * markup changes without notice, and nothing here needs to understand it —
 * it only needs to be readable while you look at what you wrote about it.
 *
 * **Many job boards refuse to be framed** (`X-Frame-Options`,
 * `frame-ancestors`), and a page cannot detect that from script: the browser
 * blocks the load without telling the embedder, and a blocked frame still
 * fires `load`. So there is no reliable "it was blocked" state to branch on,
 * and the escape hatch — open it in a new tab — is always on screen rather
 * than appearing after a failed guess.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDownIcon, ExternalLinkIcon } from 'lucide-react'
import { urlHost } from '@/lib/url'
import { cn } from 'cn'

/** Wide enough for two columns — matches the `lg:` breakpoint the page lays out at. */
function isWideViewport(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches
}

export function JobDescriptionPanel({ url }: { url: string }) {
  const { t } = useTranslation()
  // Beside the record on a wide screen, so it opens. Below it on a narrow one,
  // where a full-height frame would bury the record — and staying closed also
  // means no request to the job board until it is asked for.
  const [open, setOpen] = useState(isWideViewport)

  return (
    <section className="overflow-hidden rounded-lg border border-border/60 lg:sticky lg:top-32">
      <div className="flex items-center gap-2 bg-muted/40 px-3 py-2 text-sm">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-2 text-left font-medium"
        >
          <ChevronDownIcon className={cn('size-4 shrink-0 transition-transform', !open && '-rotate-90')} />
          <span className="shrink-0">{t('jd.title')}</span>
          <span className="truncate text-xs font-normal text-muted-foreground">{urlHost(url)}</span>
        </button>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          {t('jd.open')}
          <ExternalLinkIcon className="size-3" />
        </a>
      </div>

      {/* The explanation sits *behind* the frame rather than under it: a refused
          embed leaves a transparent blank, so the note shows through exactly
          when it is needed, and a posting that does load paints over it. Below
          the frame it would sit off-screen, which is precisely where it would
          not be read. */}
      {open && (
        <div className="relative h-[60vh] lg:h-[70vh]">
          <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-xs text-muted-foreground">
            {t('jd.blockedHint')}
          </p>
          <iframe
            src={url}
            title={t('jd.title')}
            referrerPolicy="no-referrer"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
            className="relative size-full border-0"
          />
        </div>
      )}
    </section>
  )
}
