/**
 * The per-application markdown file: same skeleton the 331 migrated
 * applications already use on cPanel (see `wip/migrate.mjs` and the real
 * files under `wip/output/md/*.md`) — company heading, role subheading,
 * status/tags, URLs, applied date, CV variant, then the interview list.
 *
 * Deliberately omits a Q&A section: there is no per-application screening
 * Q&A storage yet — that's a separate, not-yet-built piece of work — and a
 * heading with nothing under it is worse than no heading. Whatever adds that
 * storage should extend this function rather than build a second builder.
 */
import type { Application, Interview } from '@/api/types'

/** Where an application's markdown file lives on cPanel, keyed by id so it never collides. */
export function applicationMarkdownPath(id: string): string {
  return `applications/${id}.md`
}

/** One `[url](url)` line, self-linked like the migrated files. */
function urlLine(url: string): string {
  return `[${url}](${url})`
}

/** Trailing two spaces force a real line break within a paragraph, rather than the soft break markdown collapses to a space. */
function withHardBreaks(lines: string[]): string[] {
  return lines.map((line, i) => (i < lines.length - 1 ? `${line}  ` : line))
}

export function buildApplicationMarkdown(application: Application, interviews: Interview[]): string {
  const lines: string[] = [`# ${application.company}`, '', `### ${application.role}`, '']

  const statusLine = application.tags.length > 0
    ? `Status: ${application.status} · Tag: ${application.tags.join(', ')}`
    : `Status: ${application.status}`
  lines.push(statusLine, '')

  const urls = [application.urlPrimary, application.urlSecondary].filter(Boolean)
  if (urls.length > 0) {
    lines.push(...withHardBreaks(urls.map(urlLine)), '')
  }

  const appliedLines: string[] = []
  if (application.appliedAt) appliedLines.push(`Applied on ${application.appliedAt}`)
  if (application.cvVariant) appliedLines.push(`CV: ${application.cvVariant}`)
  if (appliedLines.length > 0) lines.push(...withHardBreaks(appliedLines), '')

  if (interviews.length > 0) {
    lines.push('Interviews:', '')
    interviews.forEach((interview, i) => {
      const who = [interview.contactName, interview.contactRole ? `(${interview.contactRole})` : '']
        .filter(Boolean)
        .join(' ')
      const parts = [interview.date, who ? `with ${who}` : '', interview.format ? `on ${interview.format}` : '']
        .filter(Boolean)
        .join(' ')
      lines.push(`${i + 1}. ${parts}`)
    })
    lines.push('')
  }

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n'
}
