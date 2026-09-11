import { describe, expect, it } from 'vitest'
import { EMPTY_FORM, toFormState, toManagedFields, toNewApplication } from './applicationForm'
import type { Application } from '@/api/types'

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
  mdPath: 'private/applications/APP-1.md',
  pdfPaths: ['private/pdf/APP-1.pdf'],
  tags: ['product', 'b2b'],
  screeningQA: [],
}

describe('toManagedFields', () => {
  it('carries every field the form asks about, including url_secondary/cv_variant/outcome_reason', () => {
    const patch = toManagedFields(toFormState(APP))
    expect(Object.keys(patch).sort()).toEqual(
      [
        'appliedAt',
        'company',
        'contractType',
        'cvVariant',
        'language',
        'location',
        'nextActionDate',
        'outcomeReason',
        'outcomeAt',
        'role',
        'salaryAsked',
        'salaryCurrency',
        'salaryPeriod',
        'status',
        'tags',
        'urlPrimary',
        'urlSecondary',
        'workMode',
      ].sort(),
    )
  })

  it('never mentions the fields it truly has no input for, so an edit cannot blank them', () => {
    const patch = toManagedFields(toFormState(APP)) as Record<string, unknown>
    for (const key of ['mdPath', 'pdfPaths', 'screeningQA']) {
      expect(key in patch).toBe(false)
    }
  })

  it('round-trips an application unchanged through the form', () => {
    const patch = toManagedFields(toFormState(APP))
    expect(patch).toMatchObject({
      status: 'Interviewing',
      company: 'Northwind Robotics',
      contractType: 'Full-time',
      cvVariant: 'en',
      urlSecondary: 'https://example.com/careers',
      outcomeReason: 'still open',
      salaryAsked: 95000,
      salaryPeriod: 'Year',
      tags: ['product', 'b2b'],
    })
  })

  it('reads a blank salary as null rather than zero', () => {
    expect(toManagedFields(EMPTY_FORM).salaryAsked).toBeNull()
  })

  it('drops empty tags', () => {
    expect(toManagedFields({ ...EMPTY_FORM, tags: 'product, , b2b,' }).tags).toEqual(['product', 'b2b'])
  })
})

describe('toNewApplication', () => {
  it('fills the app-written fields with the empties a fresh record has', () => {
    expect(toNewApplication(EMPTY_FORM)).toMatchObject({
      mdPath: '',
      pdfPaths: [],
      screeningQA: [],
    })
  })
})
