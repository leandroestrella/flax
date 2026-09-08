/**
 * A small read-only overview over the applications already loaded by
 * ApplicationsProvider — no new backend call. Deliberately minimal: a
 * handful of numbers that are true, not a dashboard. See lib/stats.ts for
 * the derivation, including the one judgment call (what counts as a
 * "response").
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useApplications } from '@/api/ApplicationsProvider'
import { computeStats } from '@/lib/stats'
import type { ApplicationStatus } from '@/api/types'
import { cn } from 'cn'

/** Solid fill for the bar chart — STATUS_META's classes are the soft badge tint, not a bar-strength color. */
const BAR_FILL: Record<ApplicationStatus, string> = {
  Draft: 'bg-muted-foreground/40',
  Applied: 'bg-blue-500',
  Screening: 'bg-amber-500',
  Interviewing: 'bg-violet-500',
  'Final / Offer': 'bg-emerald-500',
  Rejected: 'bg-red-500',
  Withdrawn: 'bg-muted-foreground/40',
  Ghosted: 'bg-muted-foreground/40',
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border/60 p-4">
      <h2 className="text-sm font-medium">{title}</h2>
      {children}
    </section>
  )
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-2xl font-semibold tabular-nums">{value}</span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  )
}

export function StatsPage() {
  const { t } = useTranslation()
  const { applications, interviews, settings, loading } = useApplications()

  const stats = useMemo(() => computeStats(applications, interviews, settings), [applications, interviews, settings])
  const maxStatusCount = Math.max(1, ...stats.byStatus.map((s) => s.count))
  const maxMonthCount = Math.max(1, ...stats.byMonth.map((m) => m.count))

  if (loading) {
    return <p className="p-4 text-sm text-muted-foreground">{t('list.loading')}</p>
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 p-3 sm:p-4">
      <h1 className="text-lg font-semibold">{t('stats.title')}</h1>

      {stats.total === 0 ? (
        <p className="text-sm text-muted-foreground">{t('stats.empty')}</p>
      ) : (
        <>
          <Section title={t('stats.byStatus')}>
            <div className="flex flex-col gap-2">
              {stats.byStatus.map(({ status, count }) => (
                <div key={status} className="flex items-center gap-2 text-sm">
                  <span className="w-28 shrink-0 truncate text-muted-foreground">{t(`status.${status}`)}</span>
                  <div className="h-3 flex-1 overflow-hidden rounded-full bg-muted">
                    <div
                      className={cn('h-full rounded-full', BAR_FILL[status])}
                      style={{ width: `${(count / maxStatusCount) * 100}%` }}
                    />
                  </div>
                  <span className="w-8 shrink-0 text-right tabular-nums">{count}</span>
                </div>
              ))}
            </div>
          </Section>

          <Section title={t('stats.responseRate')}>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Stat
                label={t('stats.responded')}
                value={stats.responseRate.rate === null ? '—' : `${Math.round(stats.responseRate.rate * 100)}%`}
              />
              <Stat label={t('stats.respondedCount')} value={stats.responseRate.responded} />
              <Stat label={t('stats.noResponseCount')} value={stats.responseRate.noResponse} />
              <Stat label={t('stats.stillOpenCount')} value={stats.responseRate.stillOpen} />
            </div>
            <p className="text-xs text-muted-foreground">
              {t('stats.responseRateHint', { count: stats.responseRate.withdrawn })}
            </p>
          </Section>

          <Section title={t('stats.byMonth')}>
            {stats.byMonth.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('stats.noDates')}</p>
            ) : (
              <div className="flex flex-col gap-1">
                {/* A fixed-height track for the bars, separate from their
                    labels below: with items-end (not stretch), the old
                    per-column flex-col had no defined height of its own, so
                    a child's height:X% resolved against nothing and every
                    bar rendered at ~0px regardless of count. Percentage
                    heights need a track with a real height to resolve
                    against. */}
                <div className="flex h-28 items-end gap-1.5">
                  {stats.byMonth.map(({ month, count }) => (
                    <div key={month} className="flex h-full flex-1 flex-col justify-end" title={`${month}: ${count}`}>
                      <div
                        className="w-full rounded-t bg-blue-500"
                        style={{ height: `${(count / maxMonthCount) * 100}%`, minHeight: count > 0 ? '2px' : 0 }}
                      />
                    </div>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  {stats.byMonth.map(({ month }) => (
                    <span key={month} className="flex-1 text-center text-[0.6rem] text-muted-foreground">
                      {month.slice(2)}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {stats.excludedFromByMonth > 0 && (
              <p className="text-xs text-muted-foreground">
                {t('stats.excludedFromByMonth', { count: stats.excludedFromByMonth })}
              </p>
            )}
          </Section>

          <Section title={t('stats.interviews')}>
            <div className="grid grid-cols-2 gap-4">
              <Stat label={t('stats.applicationsWithInterview')} value={stats.applicationsWithInterview} />
              <Stat label={t('stats.totalInterviews')} value={stats.totalInterviews} />
            </div>
          </Section>

          <div className="grid gap-4 sm:grid-cols-2">
            <Section title={t('stats.byLanguage')}>
              <ul className="flex flex-col gap-1.5 text-sm">
                {stats.byLanguage.map(({ value, count }) => (
                  <li key={value ?? '∅'} className="flex items-center justify-between">
                    <span className="text-muted-foreground">{value ?? t('stats.unspecified')}</span>
                    <span className="tabular-nums">{count}</span>
                  </li>
                ))}
              </ul>
            </Section>
            <Section title={t('stats.byCvVariant')}>
              <ul className="flex flex-col gap-1.5 text-sm">
                {stats.byCvVariant.map(({ value, count }) => (
                  <li key={value ?? '∅'} className="flex items-center justify-between">
                    <span className="text-muted-foreground">{value ?? t('stats.unspecified')}</span>
                    <span className="tabular-nums">{count}</span>
                  </li>
                ))}
              </ul>
            </Section>
          </div>

          {stats.salary.length > 0 && (
            <Section title={t('stats.salary')}>
              <div className="flex flex-col gap-2 text-sm">
                {stats.salary.map((group) => (
                  <div key={`${group.currency}-${group.period}`} className="flex items-center justify-between">
                    <span className="text-muted-foreground">
                      {group.currency}/{t(`salaryPeriod.${group.period}`, { defaultValue: group.period })} ({group.count})
                    </span>
                    <span className="tabular-nums">
                      {t('stats.salaryMedian', { median: group.median.toLocaleString() })} ·{' '}
                      {group.min.toLocaleString()}–{group.max.toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </Section>
          )}
        </>
      )}
    </div>
  )
}
