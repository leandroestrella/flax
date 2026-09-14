/**
 * One application, read-only, at its own URL (`/applications/:id`).
 *
 * Reading and editing are separate gestures here: clicking a row lands on this
 * page, and editing happens in the same `ApplicationFormDialog` the list uses —
 * one form, two entry points. A real route (rather than a dialog) also means
 * back/forward and a shareable link per application, and leaves room for the
 * interview timeline to live on the page.
 */
import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowLeftIcon, CheckIcon, CopyIcon, DownloadIcon, ExternalLinkIcon, PencilIcon, SparklesIcon, TrashIcon, XIcon } from 'lucide-react'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { getGuidedState, readApplicationMarkdown, writeApplicationMarkdown } from '@/api/client'
import { useApplications } from '@/api/ApplicationsProvider'
import { ApplicationFormDialog } from '@/components/ApplicationFormDialog'
import { CoverLetterSection } from '@/components/CoverLetterSection'
import { salaryDisplayText } from '@/lib/salary'
import { FieldHelp, StatusHelp } from '@/components/FieldHelp'
import { InterviewSection } from '@/components/InterviewSection'
import { ScreeningQASection } from '@/components/ScreeningQASection'
import { StatusBadge } from '@/components/StatusBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { applicationMarkdownPath, buildApplicationMarkdown } from '@/lib/applicationMarkdown'
import { downloadTextFile } from '@/lib/download'
import { isSafeHttpUrl } from '@/lib/url'
import type { Application } from '@/api/types'

/** Minimal styling for the rendered file — this is a short record, not a README. */
const markdownComponents: Components = {
  h1: ({ children }) => <h1 className="mb-2 text-lg font-semibold">{children}</h1>,
  h3: ({ children }) => <h3 className="mt-3 mb-1 text-sm font-medium text-muted-foreground">{children}</h3>,
  p: ({ children }) => <p className="my-2 text-sm leading-relaxed">{children}</p>,
  ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-5 text-sm">{children}</ul>,
  ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-5 text-sm">{children}</ol>,
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="break-all text-primary hover:underline">
      {children}
    </a>
  ),
}

/** One label/value line, with the field's explanation on its label; renders nothing when the value is empty. */
function Row({ label, help, children }: { label: string; help: ReactNode; children: ReactNode }) {
  if (children === null || children === undefined || children === '' || children === false) return null
  return (
    <div className="grid grid-cols-[8rem_1fr] gap-3 border-b border-border/60 py-2 text-sm last:border-b-0">
      <dt className="flex items-center gap-1 text-muted-foreground">
        {label}
        <FieldHelp label={label}>{help}</FieldHelp>
      </dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  )
}

function ExternalLink({ url }: { url: string }) {
  if (!isSafeHttpUrl(url)) return <span className="break-all">{url}</span>
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 underline underline-offset-2 hover:text-foreground"
    >
      <span className="break-all">{url}</span>
      <ExternalLinkIcon className="size-3 shrink-0" />
    </a>
  )
}

export function ApplicationDetailPage() {
  const { id = '' } = useParams()
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { getApplication, loading, create, update, remove, interviews } = useApplications()
  const [editing, setEditing] = useState(false)

  const application = getApplication(id)

  const [mdContent, setMdContent] = useState<string | null>(null)
  const [mdLoading, setMdLoading] = useState(false)
  const [mdCopied, setMdCopied] = useState(false)
  const [mdBusy, setMdBusy] = useState(false)
  const [mdEditing, setMdEditing] = useState(false)
  const [mdDraft, setMdDraft] = useState('')
  const mdPath = application?.mdPath

  useEffect(() => {
    setMdEditing(false)
    if (!mdPath) {
      setMdContent(null)
      return
    }
    setMdLoading(true)
    setMdContent(null)
    readApplicationMarkdown(mdPath)
      .then((content) => setMdContent(content || null))
      .finally(() => setMdLoading(false))
  }, [mdPath])

  // A job description stored by the guided flow, so a letter drafted here
  // later is tailored without pasting the posting again.
  const [storedJd, setStoredJd] = useState('')
  const appId = application?.id
  useEffect(() => {
    if (!appId) return
    let cancelled = false
    getGuidedState(appId)
      .then((state) => {
        if (!cancelled) setStoredJd(state?.jd ?? '')
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [appId])

  const back = (
    <Link
      to="/"
      className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
    >
      <ArrowLeftIcon className="size-4" />
      {t('nav.back')}
    </Link>
  )

  if (!application) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-col items-start gap-4 p-4 sm:p-6">
        {back}
        <p className="text-sm text-muted-foreground">
          {loading ? t('list.loading') : t('detail.notFound')}
        </p>
      </div>
    )
  }

  async function handleDelete(app: Application) {
    if (!window.confirm(t('row.confirmDelete', { company: app.company }))) return
    await remove(app.id)
    void navigate('/')
  }

  async function handleRegenerateMarkdown(app: Application) {
    if (mdContent && !window.confirm(t('detail.markdown.confirmRegenerate'))) return
    setMdBusy(true)
    try {
      const path = app.mdPath || applicationMarkdownPath(app.id)
      const ownInterviews = interviews.filter((i) => i.applicationId === app.id)
      const content = buildApplicationMarkdown(app, ownInterviews)
      await writeApplicationMarkdown(path, content)
      if (!app.mdPath) await update(app.id, { mdPath: path })
      setMdContent(content)
    } finally {
      setMdBusy(false)
    }
  }

  async function handleCopyMarkdown() {
    if (!mdContent) return
    try {
      await navigator.clipboard.writeText(mdContent)
      setMdCopied(true)
      setTimeout(() => setMdCopied(false), 1500)
    } catch {
      // Clipboard access can be denied; the content is still visible to select by hand.
    }
  }

  function handleDownloadMarkdown(app: Application) {
    if (!mdContent) return
    downloadTextFile(`${app.id}.md`, mdContent)
  }

  function handleStartEditMarkdown() {
    setMdDraft(mdContent ?? '')
    setMdEditing(true)
  }

  async function handleSaveMarkdown(app: Application) {
    setMdBusy(true)
    try {
      const path = app.mdPath || applicationMarkdownPath(app.id)
      await writeApplicationMarkdown(path, mdDraft)
      if (!app.mdPath) await update(app.id, { mdPath: path })
      setMdContent(mdDraft)
      setMdEditing(false)
    } finally {
      setMdBusy(false)
    }
  }

  function handleCancelEditMarkdown() {
    setMdEditing(false)
  }

  const salary = salaryDisplayText(application)

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-4 sm:p-6">
      {back}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex items-center gap-1">
            <StatusBadge status={application.status} />
            <FieldHelp label={t('field.status')}>
              <StatusHelp />
            </FieldHelp>
          </div>
          <h1 className="text-2xl leading-tight font-semibold break-words">{application.company}</h1>
          <p className="text-muted-foreground break-words">{application.role}</p>
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-2">
          {application.status === 'Draft' && (
            <Button size="sm" variant="outline" asChild>
              <Link to={`/applications/guided?id=${encodeURIComponent(application.id)}`}>
                <SparklesIcon />
                {t('guided.resume')}
              </Link>
            </Button>
          )}
          <Button size="sm" onClick={() => setEditing(true)}>
            <PencilIcon />
            {t('row.edit')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="text-destructive hover:text-destructive"
            onClick={() => void handleDelete(application)}
          >
            <TrashIcon />
            {t('row.delete')}
          </Button>
        </div>
      </div>

      {/* The record on the left, the interview timeline on the right — stacked
          below the lg breakpoint. Both cards start at the same top edge. */}
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="flex flex-col gap-5">
          {/* Empty fields are left out rather than shown as blanks — the record is
              being read here, not filled in. */}
          <dl className="flex flex-col rounded-lg border border-border/60 px-3">
            {/* The three dates that place this application in time lead the
                list, in the order they happen — created, applied, decided —
                ahead of the rest of the record. */}
            <Row label={t('field.createdAt')} help={t('help.createdAt')}>{application.createdAt.slice(0, 10)}</Row>
            <Row label={t('field.appliedAt')} help={t('help.appliedAt')}>{application.appliedAt}</Row>
            <Row label={t('field.outcomeAt')} help={t('help.outcomeAt')}>{application.outcomeAt}</Row>
            <Row label={t('field.nextActionDate')} help={t('help.nextActionDate')}>{application.nextActionDate}</Row>
            <Row label={t('field.location')} help={t('help.location')}>{application.location}</Row>
            <Row label={t('field.workMode')} help={t('help.workMode')}>{application.workMode}</Row>
            <Row label={t('field.contractType')} help={t('help.contractType')}>{application.contractType}</Row>
            <Row label={t('field.salary')} help={t('help.salary')}>{salary}</Row>
            <Row label={t('field.language')} help={t('help.language')}>{application.language}</Row>
            <Row label={t('field.url')} help={t('help.url')}>
              {application.urlPrimary ? <ExternalLink url={application.urlPrimary} /> : ''}
            </Row>
            <Row label={t('field.urlSecondary')} help={t('help.urlSecondary')}>
              {application.urlSecondary ? <ExternalLink url={application.urlSecondary} /> : ''}
            </Row>
            <Row label={t('field.outcomeReason')} help={t('help.outcomeReason')}>{application.outcomeReason}</Row>
            <Row label={t('field.tags')} help={t('help.tags')}>
              {application.tags.length > 0 ? (
                <div className="flex flex-wrap gap-1">
                  {application.tags.map((tag) => (
                    <Badge key={tag} variant="outline">
                      {tag}
                    </Badge>
                  ))}
                </div>
              ) : (
                ''
              )}
            </Row>
            <Row label={t('field.mdPath')} help={t('help.mdPath')}>{application.mdPath}</Row>
            <Row label={t('field.pdfPaths')} help={t('help.pdfPaths')}>
              {application.pdfPaths.length > 0 ? application.pdfPaths.join(', ') : ''}
            </Row>
          </dl>
        </div>

        {/* The rounds and the people behind them, on the page rather than behind
            a menu item — open an application that is in play and they are there. */}
        <InterviewSection application={application} onPatchApplication={update} />
      </div>

      <div className="flex flex-col gap-2 rounded-lg border border-border/60 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-medium">{t('detail.markdown.title')}</h2>
          <div className="flex flex-wrap gap-2">
            {mdEditing ? (
              <>
                <Button type="button" variant="ghost" size="sm" onClick={handleCancelEditMarkdown}>
                  <XIcon />
                  {t('detail.markdown.cancel')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={mdBusy || !mdDraft.trim()}
                  onClick={() => void handleSaveMarkdown(application)}
                >
                  {mdBusy ? t('detail.markdown.saving') : t('detail.markdown.save')}
                </Button>
              </>
            ) : (
              <>
                {mdContent && (
                  <>
                    <Button type="button" variant="ghost" size="sm" onClick={() => void handleCopyMarkdown()}>
                      {mdCopied ? <CheckIcon /> : <CopyIcon />}
                      {mdCopied ? t('detail.markdown.copied') : t('detail.markdown.copy')}
                    </Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => handleDownloadMarkdown(application)}>
                      <DownloadIcon />
                      {t('detail.markdown.download')}
                    </Button>
                  </>
                )}
                <Button type="button" variant="ghost" size="sm" disabled={mdLoading} onClick={handleStartEditMarkdown}>
                  <PencilIcon />
                  {t('detail.markdown.edit')}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={mdBusy}
                  onClick={() => void handleRegenerateMarkdown(application)}
                >
                  {mdContent ? t('detail.markdown.regenerate') : t('detail.markdown.generate')}
                </Button>
              </>
            )}
          </div>
        </div>
        {mdEditing ? (
          <Textarea
            value={mdDraft}
            onChange={(e) => setMdDraft(e.target.value)}
            className="min-h-64 font-mono text-sm"
          />
        ) : mdLoading ? (
          <p className="text-sm text-muted-foreground">{t('detail.markdown.loading')}</p>
        ) : mdContent ? (
          <Markdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
            {mdContent}
          </Markdown>
        ) : (
          <p className="text-sm text-muted-foreground">{t('detail.markdown.empty')}</p>
        )}
      </div>

      <ScreeningQASection application={application} onPatchApplication={update} />

      <CoverLetterSection application={application} onPatchApplication={update} jd={storedJd} />

      <ApplicationFormDialog
        open={editing}
        onOpenChange={setEditing}
        application={application}
        onCreate={create}
        onUpdate={update}
      />
    </div>
  )
}
