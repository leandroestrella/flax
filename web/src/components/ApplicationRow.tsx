/**
 * One dense list row: `[icon] company · role · applied date · tags   [due]`
 * per plan.md §5. Desktop adds columns; mobile keeps to a single line plus a
 * wrapped tag row.
 */
import { useTranslation } from 'react-i18next'
import { MoreHorizontalIcon } from 'lucide-react'
import { StatusBadge } from '@/components/StatusBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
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
  onOpenInterviews,
}: {
  application: Application
  /** Clicking the row opens the application's page — reading, not editing. */
  onOpen: () => void
  onEdit: () => void
  onDelete: () => void
  onOpenInterviews: () => void
}) {
  const { t } = useTranslation()
  const overdue = isOverdue(application.nextActionDate)

  return (
    <div
      className="flex items-center gap-3 border-b border-border/60 px-3 py-2.5 text-sm last:border-b-0 hover:bg-muted/40"
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onOpen()
      }}
    >
      <StatusBadge status={application.status} className="hidden sm:inline-flex" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-2">
        <StatusBadge status={application.status} className="sm:hidden" />
        <span className="truncate font-medium">{application.company}</span>
        <span className="hidden text-muted-foreground sm:inline">·</span>
        <span className="truncate text-muted-foreground">{application.role}</span>
        {application.appliedAt && (
          <>
            <span className="hidden text-muted-foreground sm:inline">·</span>
            <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">{application.appliedAt}</span>
          </>
        )}
        {application.tags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {application.tags.map((tag) => (
              <Badge key={tag} variant="outline" className="text-[0.65rem]">
                {tag}
              </Badge>
            ))}
          </div>
        )}
      </div>
      {application.nextActionDate && (
        <Badge variant={overdue ? 'destructive' : 'secondary'} className="shrink-0">
          {application.nextActionDate}
        </Badge>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="shrink-0"
            onClick={(e) => e.stopPropagation()}
            aria-label={t('row.actions')}
          >
            <MoreHorizontalIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
          <DropdownMenuItem onSelect={onEdit}>{t('row.edit')}</DropdownMenuItem>
          <DropdownMenuItem onSelect={onOpenInterviews}>{t('row.interviews')}</DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onSelect={onDelete}>
            {t('row.delete')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
