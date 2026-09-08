/**
 * The changelog — creation, a status transition, or deletion, for an
 * application or an interview (see apps-script/Code.js's logActivity_).
 * Deliberately not a full field-level audit trail: plain edits aren't
 * logged, only the handful of events actually worth reading as a feed.
 *
 * Its own fetch, not folded into ApplicationsProvider: unlike the list and
 * detail pages, this is read once per visit and never needs to stay in sync
 * with an in-place mutation elsewhere. Interview entries resolve their
 * parent application's company/role from the applications list already
 * loaded there — the log itself only stores the parent id, not a
 * duplicated label that could go stale.
 */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRightIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { getActivity } from '@/api/client'
import { useApplications } from '@/api/ApplicationsProvider'
import type { ActivityEntry } from '@/api/types'
import { cn } from 'cn'

const ACTION_ICON: Record<ActivityEntry['action'], typeof PlusIcon> = {
  created: PlusIcon,
  status_changed: ArrowRightIcon,
  deleted: Trash2Icon,
}

const ACTION_COLOR: Record<ActivityEntry['action'], string> = {
  created: 'text-emerald-600 bg-emerald-500/10 dark:text-emerald-400',
  status_changed: 'text-blue-600 bg-blue-500/10 dark:text-blue-400',
  deleted: 'text-red-600 bg-red-500/10 dark:text-red-400',
}

export function ActivityPage() {
  const { t } = useTranslation()
  const { getApplication } = useApplications()
  const [entries, setEntries] = useState<ActivityEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    getActivity()
      .then(setEntries)
      .catch((err) => setError(String(err)))
  }, [])

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 p-3 sm:p-4">
      <h1 className="text-lg font-semibold">{t('activity.title')}</h1>
      <p className="text-sm text-muted-foreground">{t('activity.intro')}</p>

      {error && <p className="text-sm text-destructive">{error}</p>}
      {!error && entries === null && <p className="text-sm text-muted-foreground">{t('list.loading')}</p>}
      {entries && entries.length === 0 && <p className="text-sm text-muted-foreground">{t('activity.empty')}</p>}

      {entries && entries.length > 0 && (
        <ul className="flex flex-col">
          {entries.map((entry) => {
            const Icon = ACTION_ICON[entry.action]
            // An application entry links to the record if it still exists;
            // an interview entry links to its parent application instead,
            // since the interview itself has no page of its own.
            const linkId = entry.entityType === 'application' ? entry.entityId : entry.parentId
            const stillExists = linkId ? Boolean(getApplication(linkId)) : false
            const label = (
              <>
                {entry.label || t('activity.untitled')}
                {entry.detail && <span className="text-muted-foreground"> — {entry.detail}</span>}
              </>
            )
            return (
              <li key={entry.id} className="flex items-start gap-3 border-b border-border/60 py-3 last:border-b-0">
                <span className={cn('mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full', ACTION_COLOR[entry.action])}>
                  <Icon className="size-3.5" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <p className="text-sm">
                    {stillExists ? (
                      <Link to={`/applications/${linkId}`} className="font-medium hover:underline">
                        {label}
                      </Link>
                    ) : (
                      <span className="font-medium">{label}</span>
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t(`activity.action.${entry.action}`)} · {new Date(entry.timestamp).toLocaleString()}
                  </p>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
