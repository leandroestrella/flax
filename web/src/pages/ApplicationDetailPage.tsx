/**
 * One application, read-only, at its own URL (`/applications/:id`).
 *
 * Reading and editing are separate gestures here: clicking a row lands on this
 * page, and editing happens in the same `ApplicationFormDialog` the list uses —
 * one form, two entry points. A real route (rather than a dialog) also means
 * back/forward and a shareable link per application, and leaves room for the
 * interview timeline and the job-description panel to live on the page.
 */
import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowLeftIcon, ExternalLinkIcon, PencilIcon, TrashIcon } from 'lucide-react'
import { useApplications } from '@/api/ApplicationsProvider'
import { ApplicationFormDialog } from '@/components/ApplicationFormDialog'
import { FieldHelp, StatusHelp } from '@/components/FieldHelp'
import { InterviewSection } from '@/components/InterviewSection'
import { JobDescriptionPanel } from '@/components/JobDescriptionPanel'
import { StatusBadge } from '@/components/StatusBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { isSafeHttpUrl, urlHost } from '@/lib/url'
import { cn } from 'cn'
import type { Application } from '@/api/types'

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
      {urlHost(url)}
      <ExternalLinkIcon className="size-3 shrink-0" />
    </a>
  )
}

export function ApplicationDetailPage() {
  const { id = '' } = useParams()
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { getApplication, loading, create, update, remove } = useApplications()
  const [editing, setEditing] = useState(false)

  const application = getApplication(id)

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
      <div className="mx-auto flex w-full max-w-3xl flex-col items-start gap-4 p-4 sm:p-6">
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

  const salary =
    application.salaryAsked == null
      ? ''
      : [
          application.salaryAsked.toLocaleString(),
          application.salaryCurrency,
          application.salaryPeriod ? t(`salaryPeriod.${application.salaryPeriod}`) : '',
        ]
          .filter(Boolean)
          .join(' ')

  const posting = isSafeHttpUrl(application.urlPrimary) ? application.urlPrimary : ''

  return (
    <div className={cn('mx-auto flex w-full flex-col gap-5 p-4 sm:p-6', posting ? 'max-w-3xl lg:max-w-6xl' : 'max-w-3xl')}>
      {back}

      {/* The record on the left, the posting it came from on the right — the
          two things you read together. One column when there is no posting,
          and stacked below the lg breakpoint. */}
      <div className={cn('grid items-start gap-5', posting && 'lg:grid-cols-2')}>
        <div className="flex flex-col gap-5">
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
            <div className="flex shrink-0 gap-2">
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

          {/* Empty fields are left out rather than shown as blanks — the record is
              being read here, not filled in. */}
          <dl className="flex flex-col rounded-lg border border-border/60 px-3">
            <Row label={t('field.appliedAt')} help={t('help.appliedAt')}>{application.appliedAt}</Row>
            <Row label={t('field.nextActionDate')} help={t('help.nextActionDate')}>{application.nextActionDate}</Row>
            <Row label={t('field.location')} help={t('help.location')}>{application.location}</Row>
            <Row label={t('field.workMode')} help={t('help.workMode')}>{application.workMode}</Row>
            <Row label={t('field.contractType')} help={t('help.contractType')}>{application.contractType}</Row>
            <Row label={t('field.salary')} help={t('help.salary')}>{salary}</Row>
            <Row label={t('field.language')} help={t('help.language')}>{application.language}</Row>
            <Row label={t('field.cvVariant')} help={t('help.cvVariant')}>{application.cvVariant}</Row>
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
            <Row label={t('field.createdAt')} help={t('help.createdAt')}>{application.createdAt}</Row>
          </dl>

          {/* The rounds and the people behind them, on the page rather than behind
              a menu item — open an application that is in play and they are there. */}
          <InterviewSection application={application} onPatchApplication={update} />
        </div>

        {posting && <JobDescriptionPanel url={posting} />}
      </div>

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
