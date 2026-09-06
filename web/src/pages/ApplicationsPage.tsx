/**
 * List view — the only view (no kanban board), per plan.md §5.
 * Rows are grouped by status with collapsible sections; terminal statuses
 * (Rejected/Withdrawn/Ghosted) start collapsed. A persistent filter bar
 * covers text search and status.
 */
import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { ChevronDownIcon, PlusIcon, SearchIcon } from 'lucide-react'
import { useApplications } from '@/api/useApplications'
import { ApplicationRow } from '@/components/ApplicationRow'
import { ApplicationFormDialog } from '@/components/ApplicationFormDialog'
import { InterviewSheet } from '@/components/InterviewSheet'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useAdminSlotContainer, useSubHeaderContainer } from '@/components/subheader'
import { APPLICATION_STATUSES, type Application, type ApplicationStatus } from '@/api/types'
import { STATUS_DISPLAY_ORDER } from '@/lib/status'
import { cn } from 'cn'

export function ApplicationsPage() {
  const { t } = useTranslation()
  const { applications, loading, error, create, update, remove } = useApplications()
  const adminSlot = useAdminSlotContainer()
  const subHeader = useSubHeaderContainer()

  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<ApplicationStatus | 'all'>('all')
  // Every group starts collapsed: the page opens as a per-status summary and
  // you expand the one you came for, rather than scrolling a wall of rows.
  const [collapsed, setCollapsed] = useState<Set<ApplicationStatus>>(new Set(APPLICATION_STATUSES))
  const [editing, setEditing] = useState<Application | undefined>(undefined)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [interviewsFor, setInterviewsFor] = useState<Application | null>(null)
  const [interviewsOpen, setInterviewsOpen] = useState(false)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return applications.filter((app) => {
      if (statusFilter !== 'all' && app.status !== statusFilter) return false
      if (!q) return true
      return (
        app.company.toLowerCase().includes(q) ||
        app.role.toLowerCase().includes(q) ||
        app.tags.some((tag) => tag.toLowerCase().includes(q))
      )
    })
  }, [applications, query, statusFilter])

  const groups = useMemo(() => {
    const byStatus = new Map<ApplicationStatus, Application[]>()
    for (const status of APPLICATION_STATUSES) byStatus.set(status, [])
    for (const app of filtered) byStatus.get(app.status)?.push(app)
    return STATUS_DISPLAY_ORDER.map((status) => ({ status, apps: byStatus.get(status) ?? [] })).filter(
      (group) => group.apps.length > 0,
    )
  }, [filtered])

  function toggleGroup(status: ApplicationStatus) {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(status)) next.delete(status)
      else next.add(status)
      return next
    })
  }

  function openCreate() {
    setEditing(undefined)
    setDialogOpen(true)
  }

  function openEdit(app: Application) {
    setEditing(app)
    setDialogOpen(true)
  }

  function openInterviews(app: Application) {
    setInterviewsFor(app)
    setInterviewsOpen(true)
  }

  async function handleDelete(app: Application) {
    if (!window.confirm(t('row.confirmDelete', { company: app.company }))) return
    await remove(app.id)
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-3 p-3 sm:p-4">
      {/* The primary write action lives beside sign-in (see useAdminSlotContainer). */}
      {adminSlot &&
        createPortal(
          <Button onClick={openCreate} size="sm">
            <PlusIcon />
            {t('filter.add')}
          </Button>,
          adminSlot,
        )}

      {/* The rest of the toolbar lives in the sticky header slot so it anchors while scrolling. */}
      {subHeader &&
        createPortal(
          <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-2 px-4 pb-3 sm:px-6">
            <div className="relative min-w-40 flex-1">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('filter.search')}
                className="pl-8"
              />
            </div>
            <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as ApplicationStatus | 'all')}>
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('filter.allStatuses')}</SelectItem>
                {STATUS_DISPLAY_ORDER.map((s) => (
                  <SelectItem key={s} value={s}>
                    {t(`status.${s}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>,
          subHeader,
        )}

      {loading && <p className="p-4 text-sm text-muted-foreground">{t('list.loading')}</p>}
      {error && <p className="p-4 text-sm text-destructive">{error}</p>}
      {!loading && !error && groups.length === 0 && (
        <p className="p-4 text-sm text-muted-foreground">{t('list.empty')}</p>
      )}

      <div className="flex flex-col gap-3">
        {groups.map(({ status, apps }) => {
          const isCollapsed = collapsed.has(status)
          return (
            <div key={status} className="overflow-hidden rounded-lg border border-border/60">
              <button
                type="button"
                onClick={() => toggleGroup(status)}
                className="flex w-full items-center gap-2 bg-muted/40 px-3 py-2 text-left text-sm font-medium"
              >
                <ChevronDownIcon className={cn('size-4 transition-transform', isCollapsed && '-rotate-90')} />
                <StatusBadge status={status} />
                <span className="text-muted-foreground">{apps.length}</span>
              </button>
              {!isCollapsed && (
                <div>
                  {apps.map((app) => (
                    <ApplicationRow
                      key={app.id}
                      application={app}
                      onEdit={() => openEdit(app)}
                      onDelete={() => void handleDelete(app)}
                      onOpenInterviews={() => openInterviews(app)}
                    />
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>

      <ApplicationFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        application={editing}
        onCreate={create}
        onUpdate={update}
      />

      {/* The interview timeline doubles as the detail view — flax has no detail route. */}
      <InterviewSheet
        application={interviewsFor}
        open={interviewsOpen}
        onOpenChange={setInterviewsOpen}
        onPatchApplication={update}
      />
    </div>
  )
}
