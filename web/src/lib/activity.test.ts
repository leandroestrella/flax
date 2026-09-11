import { describe, expect, it } from 'vitest'
import {
  activityDate,
  daysBetween,
  defaultAppSettings,
  isActionDue,
  isFollowUpDue,
  isGhostingSuggested,
  isOverdue,
  todayDateString,
} from './activity'
import type { Application, AppSettings, Interview } from '@/api/types'

function app(overrides: Partial<Application> = {}): Application {
  return {
    id: 'APP-1',
    createdAt: '2026-01-01T09:00:00.000Z',
    appliedAt: '2026-01-05',
    status: 'Applied',
    company: 'Northwind Robotics',
    role: 'Senior Product Manager',
    urlPrimary: '',
    urlSecondary: '',
    language: 'en',
    cvVariant: 'en',
    location: '',
    workMode: '',
    contractType: '',
    salaryAsked: null,
    salaryCurrency: '',
    salaryPeriod: '',
    nextActionDate: '',
    outcomeReason: '',
    outcomeAt: '',
    mdPath: '',
    pdfPaths: [],
    tags: [],
    screeningQA: [],
    ...overrides,
  }
}

function interview(overrides: Partial<Interview> = {}): Interview {
  return {
    id: 'INT-1',
    applicationId: 'APP-1',
    date: '2026-01-10',
    round: '1',
    format: '',
    contactName: '',
    contactRole: '',
    contactEmail: '',
    contactPhone: '',
    notes: '',
    outcome: '',
    ...overrides,
  }
}

describe('activityDate', () => {
  it('picks the latest of applied date and every interview date for this application', () => {
    const a = app({ appliedAt: '2026-01-05' })
    const interviews = [interview({ date: '2026-01-10' }), interview({ id: 'INT-2', date: '2026-01-20' })]
    expect(activityDate(a, interviews)).toEqual(new Date('2026-01-20'))
  })

  it('ignores interviews belonging to a different application', () => {
    const a = app({ id: 'APP-1', appliedAt: '2026-01-05' })
    const interviews = [interview({ applicationId: 'APP-2', date: '2026-06-01' })]
    expect(activityDate(a, interviews)).toEqual(new Date('2026-01-05'))
  })

  it('falls back to createdAt when appliedAt is blank', () => {
    const a = app({ appliedAt: '', createdAt: '2026-02-01T00:00:00.000Z' })
    expect(activityDate(a, [])).toEqual(new Date('2026-02-01T00:00:00.000Z'))
  })

  it('returns null only when there is truly nothing to go on', () => {
    const a = app({ appliedAt: '', createdAt: '' })
    expect(activityDate(a, [])).toBeNull()
  })
})

describe('daysBetween', () => {
  it('counts whole days regardless of time of day', () => {
    expect(daysBetween(new Date('2026-01-01T23:00:00'), new Date('2026-01-03T01:00:00'))).toBe(2)
  })

  it('is negative when `to` is earlier than `from`', () => {
    expect(daysBetween(new Date('2026-01-10'), new Date('2026-01-05'))).toBe(-5)
  })

  it('is zero for the same day', () => {
    expect(daysBetween(new Date('2026-01-01T02:00:00'), new Date('2026-01-01T22:00:00'))).toBe(0)
  })
})

describe('isGhostingSuggested', () => {
  const settings = defaultAppSettings()
  const now = new Date('2026-03-01')

  it('flags Applied/Screening past the threshold', () => {
    const a = app({ status: 'Applied', appliedAt: '2026-01-01' })
    expect(isGhostingSuggested(a, [], settings, now)).toBe(true)
  })

  it('does not flag before the threshold', () => {
    const a = app({ status: 'Applied', appliedAt: '2026-02-20' })
    expect(isGhostingSuggested(a, [], settings, now)).toBe(false)
  })

  it('never flags a status outside Applied/Screening, however stale', () => {
    const a = app({ status: 'Interviewing', appliedAt: '2025-01-01' })
    expect(isGhostingSuggested(a, [], settings, now)).toBe(false)
  })

  it('a recent interview resets the clock', () => {
    const a = app({ status: 'Screening', appliedAt: '2025-01-01' })
    const interviews = [interview({ date: '2026-02-25' })]
    expect(isGhostingSuggested(a, interviews, settings, now)).toBe(false)
  })

  it('honours a per-status override in settings', () => {
    const a = app({ status: 'Applied', appliedAt: '2026-02-20' }) // 9 days before `now`
    const custom: AppSettings = { ghostingThresholdDays: { Applied: 5 }, followUpThresholdDays: {} }
    expect(isGhostingSuggested(a, [], custom, now)).toBe(true)
  })
})

describe('isFollowUpDue', () => {
  const settings = defaultAppSettings()
  const now = new Date('2026-03-01')

  it('flags any eligible status past the (shorter) follow-up threshold', () => {
    const a = app({ status: 'Interviewing', appliedAt: '2026-02-01' })
    expect(isFollowUpDue(a, [], settings, now)).toBe(true)
  })

  it('does not flag Draft, Rejected, Withdrawn or Ghosted', () => {
    for (const status of ['Draft', 'Rejected', 'Withdrawn', 'Ghosted'] as const) {
      const a = app({ status, appliedAt: '2025-01-01' })
      expect(isFollowUpDue(a, [], settings, now)).toBe(false)
    }
  })
})

describe('isOverdue / isActionDue', () => {
  const now = new Date('2026-03-10')

  it('isOverdue is false for today, true for yesterday', () => {
    expect(isOverdue('2026-03-10', now)).toBe(false)
    expect(isOverdue('2026-03-09', now)).toBe(true)
  })

  it('isActionDue is true for today and for the past, false for tomorrow', () => {
    expect(isActionDue('2026-03-10', now)).toBe(true)
    expect(isActionDue('2026-03-09', now)).toBe(true)
    expect(isActionDue('2026-03-11', now)).toBe(false)
  })

  it('both are false with no date set', () => {
    expect(isOverdue('', now)).toBe(false)
    expect(isActionDue('', now)).toBe(false)
  })
})

describe('todayDateString', () => {
  it('formats a given clock as local YYYY-MM-DD, zero-padded', () => {
    expect(todayDateString(new Date(2026, 5, 2))).toBe('2026-06-02')
    expect(todayDateString(new Date(2026, 0, 9))).toBe('2026-01-09')
  })
})
