import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowLeftIcon } from 'lucide-react'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeRaw from 'rehype-raw'
import { Mermaid } from '@/components/Mermaid'
// The repo-root READMEs are the single source of truth; we render them
// verbatim. They live above web/, so vite.config allows the dev server to
// read them. README.md is the fallback for any language without its own file.
import readmeEn from '../../../README.md?raw'
import readmeIt from '../../../README.it.md?raw'
import readmeEs from '../../../README.es.md?raw'
import i18n, { type LanguageCode } from '@/i18n'

const README_BY_LANGUAGE: Record<LanguageCode, string> = {
  en: readmeEn,
  it: readmeIt,
  es: readmeEs,
}

/** The README's own language-links line points at these repo-relative paths — clicking one should switch the app's language, not navigate. */
const README_LANGUAGE_LINKS: Record<string, LanguageCode> = {
  'README.md': 'en',
  'README.it.md': 'it',
  'README.es.md': 'es',
}

/** True for links that leave the app (http/https or mailto). */
function isExternal(href: string) {
  return /^(https?:)?\/\//i.test(href) || href.startsWith('mailto:')
}

/**
 * Tailwind-styled element overrides for the README markdown. Flax doesn't use
 * the typography plugin (not installed under Tailwind v4), so each block is
 * styled by hand against the app's design tokens, and both themes are covered
 * by them.
 */
const components: Components = {
  h1: ({ children }) => (
    <h1 className="mt-8 mb-3 text-3xl font-semibold lowercase tracking-tight first:mt-0">{children}</h1>
  ),
  h2: ({ children }) => (
    <h2 className="mt-10 mb-3 border-b pb-1.5 text-xl font-semibold lowercase tracking-tight">{children}</h2>
  ),
  h3: ({ children }) => <h3 className="mt-6 mb-2 text-lg font-semibold">{children}</h3>,
  p: ({ children }) => <p className="my-4 leading-relaxed">{children}</p>,
  ul: ({ children }) => <ul className="my-4 list-disc space-y-1.5 pl-6">{children}</ul>,
  ol: ({ children }) => <ol className="my-4 list-decimal space-y-1.5 pl-6">{children}</ol>,
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="my-4 border-l-2 border-primary/40 pl-4 text-muted-foreground italic">
      {children}
    </blockquote>
  ),
  a: ({ href, children }) => {
    const langCode = href ? README_LANGUAGE_LINKS[href] : undefined
    if (langCode) {
      return (
        <button
          type="button"
          onClick={() => void i18n.changeLanguage(langCode)}
          className="text-primary hover:underline"
        >
          {children}
        </button>
      )
    }
    return href && isExternal(href) ? (
      <a href={href} target="_blank" rel="noreferrer" className="text-primary hover:underline">
        {children}
      </a>
    ) : (
      // Repo-relative links (docs/…) don't resolve in the deployed SPA, so
      // render them as plain emphasized text rather than dead links.
      <span className="font-medium">{children}</span>
    )
  },
  img: ({ src, alt, ...props }) => {
    // README image paths are repo-relative (assets/…); the SPA serves them from root.
    const resolved = typeof src === 'string' ? src.replace(/^assets\//, '/') : src
    return <img {...props} src={resolved} alt={alt ?? ''} className="my-4 max-w-full rounded-lg" />
  },
  code: ({ className, children }) => {
    // Render mermaid fences as actual diagrams rather than as their source.
    if (className?.includes('language-mermaid')) return <Mermaid chart={String(children)} />
    return className?.includes('language-') ? (
      // Fenced block (rendered inside <pre>): keep it plain, <pre> styles it.
      <code className={className}>{children}</code>
    ) : (
      <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.85em]">{children}</code>
    )
  },
  pre: ({ children, node }) => {
    // A mermaid fence renders as a diagram (via the `code` override), so drop the
    // code-block chrome around it; other fences keep the styled <pre>.
    const child = node?.children?.[0]
    const cls =
      child?.type === 'element' && Array.isArray(child.properties?.className)
        ? (child.properties.className as string[])
        : []
    if (cls.includes('language-mermaid')) return <>{children}</>
    return (
      <pre className="my-4 overflow-x-auto rounded-lg border bg-muted p-4 text-sm leading-relaxed">
        {children}
      </pre>
    )
  },
  hr: () => <hr className="my-8" />,
}

export function AboutPage() {
  const { t, i18n } = useTranslation()
  const readme = README_BY_LANGUAGE[i18n.resolvedLanguage as LanguageCode] ?? readmeEn
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-3 py-4 sm:px-4">
      <Link
        to="/"
        className="inline-flex items-center gap-1 self-start text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" /> {t('nav.back')}
      </Link>
      <div className="text-foreground">
        {/* rehypeRaw renders the README's inline HTML (e.g. the leading <img>
            avatar) instead of escaping it to literal text. The source is our own
            bundled file, not user input, so reparsing raw HTML is safe here. */}
        <Markdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeRaw]} components={components}>
          {readme}
        </Markdown>
      </div>
    </div>
  )
}
