import { describe, expect, it } from 'vitest'
import { computeStats } from './stats'
import { defaultAppSettings } from './activity'
import type { Application, AppSettings, Interview } from '@/api/types'

const NOW = new Date('2026-09-08')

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
    location: '',
    workMode: '',
    contractType: '',
    salaryAsked: '',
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

const settings: AppSettings = defaultAppSettings()

describe('computeStats', () => {
  it('counts totals and by-status, including zero-count statuses', () => {
    const apps = [app({ id: 'A1', status: 'Draft' }), app({ id: 'A2', status: 'Applied' })]
    const stats = computeStats(apps, [], settings)
    expect(stats.total).toBe(2)
    expect(stats.draftCount).toBe(1)
    const rejected = stats.byStatus.find((s) => s.status === 'Rejected')
    expect(rejected?.count).toBe(0)
    const applied = stats.byStatus.find((s) => s.status === 'Applied')
    expect(applied?.count).toBe(1)
  })

  it('treats Ghosted as no-response, not a response, despite having left Applied', () => {
    const apps = [app({ id: 'A1', status: 'Ghosted' })]
    const stats = computeStats(apps, [], settings)
    expect(stats.responseRate.noResponse).toBe(1)
    expect(stats.responseRate.responded).toBe(0)
  })

  it('treats a stale Applied application (past the ghosting threshold) as no-response', () => {
    const apps = [app({ id: 'A1', status: 'Applied', appliedAt: '2026-01-01' })]
    const stats = computeStats(apps, [], settings, NOW)
    expect(stats.responseRate.noResponse).toBe(1)
    expect(stats.responseRate.stillOpen).toBe(0)
  })

  it('treats a recent Applied application as still open, not resolved either way', () => {
    const apps = [app({ id: 'A1', status: 'Applied', appliedAt: '2026-09-05' })]
    const stats = computeStats(apps, [], settings, NOW)
    expect(stats.responseRate.stillOpen).toBe(1)
    expect(stats.responseRate.noResponse).toBe(0)
    expect(stats.responseRate.responded).toBe(0)
  })

  it('counts Interviewing/Final-Offer/Rejected as responded', () => {
    const apps = [
      app({ id: 'A1', status: 'Interviewing' }),
      app({ id: 'A2', status: 'Final / Offer' }),
      app({ id: 'A3', status: 'Rejected' }),
    ]
    const stats = computeStats(apps, [], settings)
    expect(stats.responseRate.responded).toBe(3)
  })

  it('keeps Withdrawn out of the response rate entirely', () => {
    const apps = [app({ id: 'A1', status: 'Withdrawn' })]
    const stats = computeStats(apps, [], settings)
    expect(stats.responseRate.withdrawn).toBe(1)
    expect(stats.responseRate.responded).toBe(0)
    expect(stats.responseRate.noResponse).toBe(0)
    expect(stats.responseRate.rate).toBeNull()
  })

  it('excludes Draft from the response rate', () => {
    const apps = [app({ id: 'A1', status: 'Draft' })]
    const stats = computeStats(apps, [], settings)
    expect(stats.responseRate.responded).toBe(0)
    expect(stats.responseRate.noResponse).toBe(0)
    expect(stats.responseRate.stillOpen).toBe(0)
  })

  it('computes rate as responded / (responded + noResponse)', () => {
    const apps = [
      app({ id: 'A1', status: 'Interviewing' }),
      app({ id: 'A2', status: 'Ghosted' }),
      app({ id: 'A3', status: 'Ghosted' }),
    ]
    const stats = computeStats(apps, [], settings)
    expect(stats.responseRate.rate).toBeCloseTo(1 / 3)
  })

  it('groups applications by month of appliedAt, sorted chronologically', () => {
    const apps = [
      app({ id: 'A1', appliedAt: '2026-03-15' }),
      app({ id: 'A2', appliedAt: '2026-01-02' }),
      app({ id: 'A3', appliedAt: '2026-01-20' }),
    ]
    const stats = computeStats(apps, [], settings)
    expect(stats.byMonth).toEqual([
      { month: '2026-01', count: 2 },
      { month: '2026-03', count: 1 },
    ])
  })

  it('excludes applications with no appliedAt from byMonth but counts them', () => {
    const apps = [app({ id: 'A1', appliedAt: '' }), app({ id: 'A2', appliedAt: '2026-01-02' })]
    const stats = computeStats(apps, [], settings)
    expect(stats.excludedFromByMonth).toBe(1)
    expect(stats.byMonth).toEqual([{ month: '2026-01', count: 1 }])
  })

  it('counts applications that reached at least one interview, and total interviews', () => {
    const apps = [app({ id: 'A1' }), app({ id: 'A2' })]
    const interviews = [
      interview({ id: 'I1', applicationId: 'A1', date: '2026-01-10' }),
      interview({ id: 'I2', applicationId: 'A1', date: '2026-01-20' }),
    ]
    const stats = computeStats(apps, interviews, settings)
    expect(stats.applicationsWithInterview).toBe(1)
    expect(stats.totalInterviews).toBe(2)
  })

  it('groups by language, naming missing values as null rather than dropping them', () => {
    const apps = [
      app({ id: 'A1', language: 'en' }),
      app({ id: 'A2', language: 'en' }),
      app({ id: 'A3', language: '' }),
    ]
    const stats = computeStats(apps, [], settings)
    expect(stats.byLanguage).toEqual([
      { value: 'en', count: 2 },
      { value: null, count: 1 },
    ])
  })

  it('computes median and range of salaryAsked, grouped by currency and period', () => {
    const apps = [
      app({ id: 'A1', salaryAsked: '60000', salaryCurrency: 'EUR', salaryPeriod: 'Year' }),
      app({ id: 'A2', salaryAsked: '80000', salaryCurrency: 'EUR', salaryPeriod: 'Year' }),
      app({ id: 'A3', salaryAsked: '100000', salaryCurrency: 'EUR', salaryPeriod: 'Year' }),
      app({ id: 'A4', salaryAsked: '' }),
    ]
    const stats = computeStats(apps, [], settings)
    expect(stats.salary).toEqual([{ currency: 'EUR', period: 'Year', count: 3, median: 80000, min: 60000, max: 100000 }])
  })

  it('keeps salary groups for different currencies/periods separate', () => {
    const apps = [
      app({ id: 'A1', salaryAsked: '60000', salaryCurrency: 'EUR', salaryPeriod: 'Year' }),
      app({ id: 'A2', salaryAsked: '5000', salaryCurrency: 'USD', salaryPeriod: 'Month' }),
    ]
    const stats = computeStats(apps, [], settings)
    expect(stats.salary).toHaveLength(2)
  })

  it('parses salary text: a range counts at its low end, text with no number is excluded', () => {
    const apps = [
      app({ id: 'A1', salaryAsked: '$75,000–85,000 USD gross annual' }),
      app({ id: 'A2', salaryAsked: '70000', salaryCurrency: 'USD', salaryPeriod: 'Year' }),
      app({ id: 'A3', salaryAsked: 'negotiable' }),
    ]
    const stats = computeStats(apps, [], settings)
    expect(stats.salary).toEqual([{ currency: 'USD', period: 'Year', count: 2, median: 72500, min: 70000, max: 75000 }])
    expect(stats.excludedFromSalary).toBe(1)
  })
})
