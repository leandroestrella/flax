/**
 * One list row, two lines on every viewport — one layout to maintain, and
 * room for the role to be a link:
 *
 *   company · role ↗                          [status] [⋯]
 *   applied date · tags · next action
 *
 * The role points at the job posting, which is the one field where the
 * natural gesture is "take me to the ad" rather than "open the record".
 */
import { useTranslation } from 'react-i18next'
import { ExternalLinkIcon, MoreHorizontalIcon } from 'lucide-react'
import { StatusBadge } from '@/components/StatusBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { TruncatedText } from '@/components/TruncatedText'
import { isSafeHttpUrl } from '@/lib/url'
import type { Application } from '@/api/types'

function isOverdue(dateStr: string): boolean {
  if (!dateStr) return false
  return new Date(dateStr) < new Date(new Date().toDateString())
}

export function ApplicationRow({
  application,
  onOpen,
  onEdit,
  onDelete,
}: {
  application: Application
  /** Clicking the row opens the application's page — reading, not editing. */
  onOpen: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const { t } = useTranslation()
  const overdue = isOverdue(application.nextActionDate)
  const linked = isSafeHttpUrl(application.urlPrimary)

  return (
    <div
      className="flex items-start gap-3 border-b border-border/60 px-3 py-2.5 text-sm last:border-b-0 hover:bg-muted/40"
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onOpen()
      }}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex min-w-0 items-center gap-2">
          <TruncatedText className="font-medium">{application.company}</TruncatedText>
          <span className="text-muted-foreground">·</span>
          {/* The link must not swallow the row click. */}
          {linked ? (
            <a
              href={application.urlPrimary}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex min-w-0 items-center gap-1 text-muted-foreground hover:text-foreground hover:underline"
            >
              <TruncatedText>{application.role}</TruncatedText>
              <ExternalLinkIcon className="size-3 shrink-0" />
            </a>
          ) : (
            <TruncatedText className="text-muted-foreground">{application.role}</TruncatedText>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {application.appliedAt && <span className="tabular-nums">{application.appliedAt}</span>}
          {application.tags.map((tag) => (
            <Badge key={tag} variant="outline" className="text-[0.65rem]">
              {tag}
            </Badge>
          ))}
          {application.nextActionDate && (
            <Badge variant={overdue ? 'destructive' : 'secondary'}>{application.nextActionDate}</Badge>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <StatusBadge status={application.status} />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              /* The drawn button stays small, but its hit area grows to a
                 thumb-sized 44px so opening the menu and opening the
                 application are not the same gesture on a phone. */
              className="relative shrink-0 after:absolute after:-inset-2 after:content-['']"
              onClick={(e) => e.stopPropagation()}
              aria-label={t('row.actions')}
            >
              <MoreHorizontalIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
            <DropdownMenuItem onSelect={onEdit}>{t('row.edit')}</DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={onDelete}>
              {t('row.delete')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  )
}
