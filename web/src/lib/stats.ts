/**
 * Derived numbers for the stats page — a handful of counts, not a
 * dashboard. Everything here is a pure function over the applications/
 * interviews the list already fetched; no new backend call.
 *
 * The one judgment call: what counts as a "response". A literal reading of
 * "left Applied at all" would count Ghosted as a response, since Ghosted is
 * a different status from Applied — but marking something Ghosted means the
 * opposite: no reply ever came. So Ghosted, and an Applied/Screening
 * application that has gone quiet past the same threshold the ghosting
 * suggestion badge uses, both count as "no response" here. Withdrawn is left
 * out of the rate entirely — it can mean either side acted first, and
 * there's nothing in the data model to tell which — a stat guessing at that
 * would be a false, flattering number, worse than no number at all.
 */
import { GHOSTING_ELIGIBLE_STATUSES, isGhostingSuggested } from '@/lib/activity'
import { STATUS_DISPLAY_ORDER } from '@/lib/status'
import type { Application, ApplicationStatus, AppSettings, Interview } from '@/api/types'
import { parseSalaryText } from '@/lib/salary'

export interface StatusCount {
  status: ApplicationStatus
  count: number
}

export interface CategoryCount {
  /** The raw value (e.g. an ISO language code), or null for "not set". */
  value: string | null
  count: number
}

export interface MonthCount {
  /** YYYY-MM */
  month: string
  count: number
}

export interface SalaryGroup {
  currency: string
  period: string
  count: number
  median: number
  min: number
  max: number
}

export interface ResponseRate {
  responded: number
  noResponse: number
  /** Applied/Screening, not yet past the ghosting threshold — too early to call. */
  stillOpen: number
  withdrawn: number
  /** null when there's nothing resolved yet to compute a rate from. */
  rate: number | null
}

export interface Stats {
  total: number
  draftCount: number
  byStatus: StatusCount[]
  responseRate: ResponseRate
  byMonth: MonthCount[]
  /** appliedAt missing — excluded from byMonth, counted so the page can say so. */
  excludedFromByMonth: number
  applicationsWithInterview: number
  totalInterviews: number
  byLanguage: CategoryCount[]
  salary: SalaryGroup[]
  /** Applications whose salary text has no number to read. */
  excludedFromSalary: number
}

function median(sorted: number[]): number {
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid]
}

/** Groups by an arbitrary string, treating '' as "not set" (null). Sorted by count, descending. */
function countBy<T>(items: T[], key: (item: T) => string): CategoryCount[] {
  const counts = new Map<string, number>()
  for (const item of items) {
    const raw = key(item)
    counts.set(raw, (counts.get(raw) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value: value === '' ? null : value, count }))
    .sort((a, b) => b.count - a.count)
}

export function computeStats(
  applications: Application[],
  interviews: Interview[],
  settings: AppSettings,
  now: Date = new Date(),
): Stats {
  const total = applications.length
  const draftCount = applications.filter((a) => a.status === 'Draft').length

  const byStatusMap = new Map<ApplicationStatus, number>()
  for (const app of applications) byStatusMap.set(app.status, (byStatusMap.get(app.status) ?? 0) + 1)
  const byStatus: StatusCount[] = STATUS_DISPLAY_ORDER.map((status) => ({
    status,
    count: byStatusMap.get(status) ?? 0,
  }))

  let responded = 0
  let noResponse = 0
  let stillOpen = 0
  let withdrawn = 0
  for (const app of applications) {
    if (app.status === 'Draft') continue
    if (app.status === 'Withdrawn') {
      withdrawn++
    } else if (app.status === 'Ghosted') {
      noResponse++
    } else if (GHOSTING_ELIGIBLE_STATUSES.includes(app.status)) {
      // Applied or Screening: still genuinely open, or gone quiet past the
      // same threshold the ghosting-suggestion badge uses.
      if (isGhostingSuggested(app, interviews, settings, now)) noResponse++
      else stillOpen++
    } else {
      // Interviewing, Final / Offer, Rejected — some signal came back either way.
      responded++
    }
  }
  const resolved = responded + noResponse
  const responseRate: ResponseRate = {
    responded,
    noResponse,
    stillOpen,
    withdrawn,
    rate: resolved > 0 ? responded / resolved : null,
  }

  const withAppliedAt = applications.filter((a) => a.appliedAt)
  const monthCounts = new Map<string, number>()
  for (const app of withAppliedAt) {
    const month = app.appliedAt.slice(0, 7) // YYYY-MM
    monthCounts.set(month, (monthCounts.get(month) ?? 0) + 1)
  }
  const byMonth: MonthCount[] = [...monthCounts.entries()]
    .map(([month, count]) => ({ month, count }))
    .sort((a, b) => a.month.localeCompare(b.month))
  const excludedFromByMonth = total - withAppliedAt.length

  const applicationIdsWithInterview = new Set(interviews.map((i) => i.applicationId))
  const applicationsWithInterview = applications.filter((a) => applicationIdsWithInterview.has(a.id)).length

  const byLanguage = countBy(applications, (a) => a.language)

  // Salary is free text: each one is parsed back into numbers, and a range
  // counts at its low end so it compares with the single figures older
  // applications stored. Text with no number in it is counted, not guessed.
  const salaryGroups = new Map<string, number[]>()
  let excludedFromSalary = 0
  for (const app of applications) {
    if (!String(app.salaryAsked ?? '').trim()) continue
    const parsed = parseSalaryText(app.salaryAsked, { currency: app.salaryCurrency, period: app.salaryPeriod })
    if (!parsed) {
      excludedFromSalary++
      continue
    }
    const key = `${parsed.currency || '?'}/${parsed.period || '?'}`
    const list = salaryGroups.get(key) ?? []
    list.push(parsed.min)
    salaryGroups.set(key, list)
  }
  const salary: SalaryGroup[] = [...salaryGroups.entries()]
    .map(([key, values]) => {
      const [currency, period] = key.split('/')
      const sorted = [...values].sort((a, b) => a - b)
      return {
        currency,
        period,
        count: sorted.length,
        median: median(sorted),
        min: sorted[0],
        max: sorted[sorted.length - 1],
      }
    })
    .sort((a, b) => b.count - a.count)

  return {
    total,
    draftCount,
    byStatus,
    responseRate,
    byMonth,
    excludedFromByMonth,
    applicationsWithInterview,
    totalInterviews: interviews.length,
    byLanguage,
    salary,
    excludedFromSalary,
  }
}
