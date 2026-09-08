/**
 * List view — the home view (no kanban board), per plan.md §5.
 * Rows are grouped by status with collapsible sections; every group starts
 * collapsed. A persistent filter bar covers text search and status. Clicking
 * a row opens the application's own page; editing stays in the dialog.
 *
 * The filters and the collapsed groups live in `ApplicationsProvider`, not
 * here, so coming back from a detail page finds the list as it was left.
 */
import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AlarmClockIcon, ChevronDownIcon, PlusIcon, SearchIcon } from 'lucide-react'
import { useApplications } from '@/api/ApplicationsProvider'
import { ApplicationRow } from '@/components/ApplicationRow'
import { ApplicationFormDialog } from '@/components/ApplicationFormDialog'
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
import { FieldHelp, StatusHelp } from '@/components/FieldHelp'
import { useAdminSlotContainer, useSubHeaderContainer } from '@/components/subheader'
import { APPLICATION_STATUSES, TERMINAL_STATUSES, type Application, type ApplicationStatus } from '@/api/types'
import { STATUS_DISPLAY_ORDER } from '@/lib/status'
import { isActionDue } from '@/lib/activity'
import { cn } from 'cn'

export function ApplicationsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const {
    applications,
    loading,
    error,
    create,
    update,
    remove,
    interviews,
    settings,
    query,
    setQuery,
    statusFilter,
    setStatusFilter,
    collapsed,
    toggleGroup,
  } = useApplications()
  const adminSlot = useAdminSlotContainer()
  const subHeader = useSubHeaderContainer()

  const [editing, setEditing] = useState<Application | undefined>(undefined)
  const [dialogOpen, setDialogOpen] = useState(false)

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

  // Not collapsible and not tied to the status filter — its whole purpose is
  // "what needs doing right now," so it stays visible however the list below
  // is filtered. Terminal statuses are excluded: nothing is done there.
  const due = useMemo(
    () =>
      applications
        .filter((app) => !TERMINAL_STATUSES.includes(app.status) && isActionDue(app.nextActionDate))
        .sort((a, b) => a.nextActionDate.localeCompare(b.nextActionDate)),
    [applications],
  )

  function openCreate() {
    setEditing(undefined)
    setDialogOpen(true)
  }

  function openEdit(app: Application) {
    setEditing(app)
    setDialogOpen(true)
  }

  async function handleDelete(app: Application) {
    if (!window.confirm(t('row.confirmDelete', { company: app.company }))) return
    await remove(app.id)
  }

  async function handleGhost(app: Application) {
    await update(app.id, { status: 'Ghosted' })
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-3 p-3 sm:p-4">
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
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-2 px-4 pb-3 sm:px-6">
            <div className="relative min-w-40 flex-1">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('filter.search')}
                className="pl-8"
              />
            </div>
            <div className="flex items-center gap-1.5">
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
              {/* What the eight statuses mean — attached to the filter, which is
                  the one place every status name is listed together. */}
              <FieldHelp label={t('field.status')}>
                <StatusHelp />
              </FieldHelp>
            </div>
          </div>,
          subHeader,
        )}

      {loading && <p className="p-4 text-sm text-muted-foreground">{t('list.loading')}</p>}
      {error && <p className="p-4 text-sm text-destructive">{error}</p>}
      {!loading && !error && groups.length === 0 && (
        <p className="p-4 text-sm text-muted-foreground">{t('list.empty')}</p>
      )}

      {!loading && !error && due.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-amber-500/40">
          <div className="flex items-center gap-2 bg-amber-500/10 px-3 py-2 text-sm font-medium text-amber-700 dark:text-amber-400">
            <AlarmClockIcon className="size-4" />
            {t('list.due')}
            <span className="text-amber-700/70 dark:text-amber-400/70">{due.length}</span>
          </div>
          <div>
            {due.map((app) => (
              <ApplicationRow
                key={app.id}
                application={app}
                interviews={interviews}
                settings={settings}
                onOpen={() => void navigate(`/applications/${app.id}`)}
                onEdit={() => openEdit(app)}
                onDelete={() => void handleDelete(app)}
                onGhost={() => void handleGhost(app)}
              />
            ))}
          </div>
        </div>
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
                      interviews={interviews}
                      settings={settings}
                      onOpen={() => void navigate(`/applications/${app.id}`)}
                      onEdit={() => openEdit(app)}
                      onDelete={() => void handleDelete(app)}
                      onGhost={() => void handleGhost(app)}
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
    </div>
  )
}
