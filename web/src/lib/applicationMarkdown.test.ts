import { describe, expect, it } from 'vitest'
import { applicationMarkdownPath, buildApplicationMarkdown, normalizeMdPath } from './applicationMarkdown'
import type { Application, Interview } from '@/api/types'

const APP: Application = {
  id: 'APP-1',
  createdAt: '2026-06-01T09:00:00.000Z',
  appliedAt: '2026-06-02',
  status: 'Interviewing',
  company: 'Northwind Robotics',
  role: 'Senior Product Manager',
  urlPrimary: 'https://example.com/jobs/northwind-pm',
  urlSecondary: 'https://example.com/careers',
  language: 'en',
  cvVariant: 'en',
  location: 'Remote',
  workMode: 'Remote',
  contractType: 'Full-time',
  salaryAsked: 95000,
  salaryCurrency: 'EUR',
  salaryPeriod: 'Year',
  nextActionDate: '2026-09-10',
  outcomeReason: 'still open',
  outcomeAt: '',
  mdPath: 'applications/APP-1.md',
  pdfPaths: [],
  tags: ['product', 'b2b'],
  screeningQA: [],
}

const INTERVIEW: Interview = {
  id: 'INT-1',
  applicationId: 'APP-1',
  date: '2026-07-01',
  round: '1',
  format: 'Video call',
  contactName: 'Jamie Lee',
  contactRole: 'HR',
  contactEmail: '',
  contactPhone: '',
  notes: '',
  outcome: '',
}

describe('applicationMarkdownPath', () => {
  it('is keyed by id so it never collides', () => {
    expect(applicationMarkdownPath('APP-1')).toBe('applications/APP-1.md')
  })
})

describe('normalizeMdPath', () => {
  it('strips the legacy private/ prefix the migrated rows carry', () => {
    expect(normalizeMdPath('private/applications/001-acme.md')).toBe('applications/001-acme.md')
  })

  it('leaves an already-relative path untouched', () => {
    expect(normalizeMdPath('applications/APP-1.md')).toBe('applications/APP-1.md')
  })
})

describe('buildApplicationMarkdown', () => {
  it('renders the company heading, role subheading, status/tags, urls, applied date and cv', () => {
    const md = buildApplicationMarkdown(APP, [])
    expect(md).toContain('# Northwind Robotics')
    expect(md).toContain('### Senior Product Manager')
    expect(md).toContain('Status: Interviewing · Tag: product, b2b')
    expect(md).toContain('[https://example.com/jobs/northwind-pm](https://example.com/jobs/northwind-pm)')
    expect(md).toContain('[https://example.com/careers](https://example.com/careers)')
    expect(md).toContain('Applied on 2026-06-02')
    expect(md).toContain('CV: en')
  })

  it('lists interviews when there are any', () => {
    const md = buildApplicationMarkdown(APP, [INTERVIEW])
    expect(md).toContain('Interviews:')
    expect(md).toContain('1. 2026-07-01 with Jamie Lee (HR) on Video call')
  })

  it('omits the interviews section entirely when there are none', () => {
    expect(buildApplicationMarkdown(APP, [])).not.toContain('Interviews:')
  })

  it('drops empty fields rather than rendering blanks', () => {
    const bare: Application = {
      ...APP,
      urlSecondary: '',
      appliedAt: '',
      cvVariant: '',
      tags: [],
    }
    const md = buildApplicationMarkdown(bare, [])
    expect(md).toBe('# Northwind Robotics\n\n### Senior Product Manager\n\nStatus: Interviewing\n\n[https://example.com/jobs/northwind-pm](https://example.com/jobs/northwind-pm)\n')
  })

  it('never leaves more than one blank line between sections', () => {
    const md = buildApplicationMarkdown(APP, [INTERVIEW])
    expect(md).not.toMatch(/\n{3,}/)
  })

  it('ends with exactly one trailing newline', () => {
    const md = buildApplicationMarkdown(APP, [INTERVIEW])
    expect(md.endsWith('\n')).toBe(true)
    expect(md.endsWith('\n\n')).toBe(false)
  })
})
