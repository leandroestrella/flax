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
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { BellIcon, ExternalLinkIcon, GhostIcon, MoreHorizontalIcon } from 'lucide-react'
import { StatusBadge } from '@/components/StatusBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { TruncatedText } from '@/components/TruncatedText'
import { isSafeHttpUrl } from '@/lib/url'
import { isFollowUpDue, isGhostingSuggested, isOverdue } from '@/lib/activity'
import type { Application, AppSettings, Interview } from '@/api/types'

export function ApplicationRow({
  application,
  interviews,
  settings,
  onOpen,
  onEdit,
  onDelete,
  onGhost,
}: {
  application: Application
  /** Every interview, unfiltered — the row filters to its own application id. */
  interviews: Interview[]
  settings: AppSettings
  /** Clicking the row opens the application's page — reading, not editing. */
  onOpen: () => void
  onEdit: () => void
  onDelete: () => void
  /** Called only after the ghosting-suggestion badge's own confirm — never automatic. */
  onGhost: () => void
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const overdue = isOverdue(application.nextActionDate)
  const ghostingSuggested = isGhostingSuggested(application, interviews, settings)
  // Suppressed once the harder ghosting suggestion is already showing — no need for two badges saying the same thing at different volumes.
  const followUpDue = !ghostingSuggested && isFollowUpDue(application, interviews, settings)
  const linked = isSafeHttpUrl(application.urlPrimary)
  const [confirmGhostOpen, setConfirmGhostOpen] = useState(false)

  function handleGhostClick(e: React.MouseEvent) {
    e.stopPropagation()
    setConfirmGhostOpen(true)
  }

  function confirmGhost() {
    setConfirmGhostOpen(false)
    onGhost()
  }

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
          {ghostingSuggested && (
            <button
              type="button"
              onClick={handleGhostClick}
              /* Same 44px-hit-area trick as the ⋯ menu button — a badge this small would otherwise be a poor touch target. */
              className="relative inline-flex after:absolute after:-inset-2 after:content-['']"
            >
              <Badge variant="destructive" className="cursor-pointer [&>svg]:size-3">
                <GhostIcon />
                {t('row.ghostingSuggested')}
              </Badge>
            </button>
          )}
          {followUpDue && (
            <Badge variant="outline" className="text-amber-600 dark:text-amber-400 [&>svg]:size-3">
              <BellIcon />
              {t('row.followUpDue')}
            </Badge>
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
            {application.status === 'Draft' && (
              <DropdownMenuItem onSelect={() => void navigate(`/applications/guided?id=${encodeURIComponent(application.id)}`)}>
                {t('guided.resume')}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem variant="destructive" onSelect={onDelete}>
              {t('row.delete')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* A real dialog rather than window.confirm — styled consistently with
          the rest of the app, and stoppable mid-click without the row's own
          onOpen firing underneath it (React re-delegates portal events
          through the component tree, so an unguarded click here would still
          reach the row). */}
      <Dialog open={confirmGhostOpen} onOpenChange={setConfirmGhostOpen}>
        <DialogContent onClick={(e) => e.stopPropagation()}>
          <DialogHeader>
            <DialogTitle>{t('row.confirmGhostTitle')}</DialogTitle>
            <DialogDescription>{t('row.confirmGhost', { company: application.company })}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">{t('row.cancel')}</Button>
            </DialogClose>
            <Button variant="destructive" onClick={confirmGhost}>
              {t('row.confirmGhostAction')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
