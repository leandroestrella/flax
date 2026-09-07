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
  mdPath: 'private/applications/APP-1.md',
  pdfPaths: ['private/pdf/APP-1.pdf'],
  tags: ['product', 'b2b'],
}

describe('toManagedFields', () => {
  it('carries only the fields the form asks about', () => {
    const patch = toManagedFields(toFormState(APP))
    expect(Object.keys(patch).sort()).toEqual(
      [
        'appliedAt',
        'company',
        'contractType',
        'language',
        'location',
        'nextActionDate',
        'role',
        'salaryAsked',
        'salaryCurrency',
        'salaryPeriod',
        'status',
        'tags',
        'urlPrimary',
        'workMode',
      ].sort(),
    )
  })

  it('never mentions the fields it has no input for, so an edit cannot blank them', () => {
    const patch = toManagedFields(toFormState(APP)) as Record<string, unknown>
    for (const key of ['urlSecondary', 'cvVariant', 'outcomeReason', 'mdPath', 'pdfPaths']) {
      expect(key in patch).toBe(false)
    }
  })

  it('round-trips an application unchanged through the form', () => {
    const patch = toManagedFields(toFormState(APP))
    expect(patch).toMatchObject({
      status: 'Interviewing',
      company: 'Northwind Robotics',
      contractType: 'Full-time',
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
      urlSecondary: '',
      cvVariant: '',
      outcomeReason: '',
      mdPath: '',
      pdfPaths: [],
    })
  })
})
