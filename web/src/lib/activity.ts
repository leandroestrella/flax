/**
 * The ghosting suggestion, the follow-up nudge, and the "due" list — all
 * derived, none stored: a rejected `last_activity_at` column would need
 * updating from every place activity happens and go stale the first time
 * one is missed; everything here is instead computed fresh from data the
 * app already has.
 *
 * One deliberate gap from the original design: activity date was meant to
 * be the most recent of applied date, latest interview date, or the last
 * manual status change. Nothing in the data model timestamps a status
 * change (no `updated_at` on an application row at all), and capturing it
 * would mean a new sheet column — so it's dropped. Activity date here is
 * only applied date and interview dates. An application whose sole activity
 * was a manual status bump with no interview logged can read as stale a
 * little early; low stakes, since the ghosting suggestion is a prompt, never
 * an automatic transition.
 */
import type { Application, ApplicationStatus, AppSettings, Interview } from '@/api/types'

/** Eligible for the ghosting suggestion. Terminal statuses are already resolved; Draft has no activity yet to go stale. */
export const GHOSTING_ELIGIBLE_STATUSES: ApplicationStatus[] = ['Applied', 'Screening']

/** Eligible for the softer follow-up nudge — anywhere you might be waiting on someone to get back to you. */
export const FOLLOW_UP_ELIGIBLE_STATUSES: ApplicationStatus[] = ['Applied', 'Screening', 'Interviewing', 'Final / Offer']

export const DEFAULT_GHOSTING_THRESHOLD_DAYS = 45
export const DEFAULT_FOLLOW_UP_THRESHOLD_DAYS = 14

export function defaultAppSettings(): AppSettings {
  const ghostingThresholdDays: Partial<Record<ApplicationStatus, number>> = {}
  const followUpThresholdDays: Partial<Record<ApplicationStatus, number>> = {}
  for (const status of GHOSTING_ELIGIBLE_STATUSES) ghostingThresholdDays[status] = DEFAULT_GHOSTING_THRESHOLD_DAYS
  for (const status of FOLLOW_UP_ELIGIBLE_STATUSES) followUpThresholdDays[status] = DEFAULT_FOLLOW_UP_THRESHOLD_DAYS
  return { ghostingThresholdDays, followUpThresholdDays }
}

/**
 * The most recent of applied date and every logged interview date for this
 * application. `createdAt` is a fallback for the rare row with no
 * `appliedAt` set (a status bumped past Draft by hand without filling it
 * in) so activity date is never left undefined for an eligible status.
 */
export function activityDate(app: Application, interviews: Interview[]): Date | null {
  const candidates = [app.appliedAt, app.createdAt, ...interviews.filter((i) => i.applicationId === app.id).map((i) => i.date)]
    .filter(Boolean)
    .map((d) => new Date(d))
    .filter((d) => !isNaN(d.getTime()))
  if (candidates.length === 0) return null
  return candidates.reduce((latest, d) => (d > latest ? d : latest))
}

/** Whole days `to` is after `from`, ignoring time of day. Negative when `to` is earlier. */
export function daysBetween(from: Date, to: Date): number {
  const MS_PER_DAY = 24 * 60 * 60 * 1000
  const fromDay = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime()
  const toDay = new Date(to.getFullYear(), to.getMonth(), to.getDate()).getTime()
  return Math.round((toDay - fromDay) / MS_PER_DAY)
}

/** Applied or Screening, quiet past the ghosting threshold. Always a suggestion — nothing here writes a status. */
export function isGhostingSuggested(app: Application, interviews: Interview[], settings: AppSettings, now: Date = new Date()): boolean {
  if (!GHOSTING_ELIGIBLE_STATUSES.includes(app.status)) return false
  const threshold = settings.ghostingThresholdDays[app.status] ?? DEFAULT_GHOSTING_THRESHOLD_DAYS
  const activity = activityDate(app, interviews)
  return activity !== null && daysBetween(activity, now) >= threshold
}

/** Any active status, quiet past the (shorter) follow-up threshold — a softer signal than the ghosting suggestion. */
export function isFollowUpDue(app: Application, interviews: Interview[], settings: AppSettings, now: Date = new Date()): boolean {
  if (!FOLLOW_UP_ELIGIBLE_STATUSES.includes(app.status)) return false
  const threshold = settings.followUpThresholdDays[app.status] ?? DEFAULT_FOLLOW_UP_THRESHOLD_DAYS
  const activity = activityDate(app, interviews)
  return activity !== null && daysBetween(activity, now) >= threshold
}

/** Strictly in the past — what turns the next-action badge red on a row. */
export function isOverdue(nextActionDate: string, now: Date = new Date()): boolean {
  if (!nextActionDate) return false
  return daysBetween(new Date(nextActionDate), now) > 0
}

/** Today or in the past — what puts a row in the "due" section, one day earlier than "overdue" so today's actions don't hide until they're already late. */
export function isActionDue(nextActionDate: string, now: Date = new Date()): boolean {
  if (!nextActionDate) return false
  return daysBetween(new Date(nextActionDate), now) >= 0
}

/** Local `YYYY-MM-DD`, matching what an `<input type="date">` reads and writes — mirrors apps-script/applications.js's `todayDateString`. */
export function todayDateString(now: Date = new Date()): string {
  const month = now.getMonth() + 1
  const day = now.getDate()
  return `${now.getFullYear()}-${month < 10 ? '0' : ''}${month}-${day < 10 ? '0' : ''}${day}`
}
