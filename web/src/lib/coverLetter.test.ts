import { describe, expect, it } from 'vitest'
import { buildCoverLetter, coverLetterBodyPath, coverLetterPdfPath, defaultCoverLetterLanguage } from './coverLetter'
import { EMPTY_PROFILE } from '@/api/types'
import type { Application, Profile } from '@/api/types'

const NOW = new Date('2026-08-18T12:00:00.000Z')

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
    mdPath: '',
    pdfPaths: [],
    tags: [],
    ...overrides,
  }
}

function profile(overrides: Partial<Profile> = {}): Profile {
  return { ...EMPTY_PROFILE, fullName: 'Jordan Rivera', location: 'Lisbon, Italy', ...overrides }
}

describe('coverLetterBodyPath / coverLetterPdfPath', () => {
  it('keys by both application id and language, so switching language edits a separate draft', () => {
    expect(coverLetterBodyPath('APP-1', 'en')).toBe('cover-letters/APP-1-en.md')
    expect(coverLetterBodyPath('APP-1', 'it')).toBe('cover-letters/APP-1-it.md')
    expect(coverLetterPdfPath('APP-1', 'es')).toBe('cover-letters/APP-1-es.pdf')
  })
})

describe('defaultCoverLetterLanguage', () => {
  it('uses the application language when it is one of the three supported', () => {
    expect(defaultCoverLetterLanguage(app({ language: 'it' }))).toBe('it')
  })

  it('falls back to english when the application language is empty or unsupported', () => {
    expect(defaultCoverLetterLanguage(app({ language: '' }))).toBe('en')
    expect(defaultCoverLetterLanguage(app({ language: 'fr' }))).toBe('en')
  })
})

describe('buildCoverLetter', () => {
  it('assembles the english letter with the role/company subject line and the body verbatim', () => {
    const text = buildCoverLetter(app(), profile(), 'I would bring three years of platform experience.', 'en', NOW)
    expect(text).toContain('Dear Hiring Team,')
    expect(text).toContain('Re: application for Senior Product Manager at Northwind Robotics')
    expect(text).toContain('I would bring three years of platform experience.')
    expect(text).toContain('Best regards,')
    expect(text).toContain('Jordan Rivera')
    expect(text).toContain('August 18, 2026')
  })

  it('assembles the italian letter with its own salutation, subject line, sign-off and date format', () => {
    const text = buildCoverLetter(app(), profile(), 'Porterei tre anni di esperienza.', 'it', NOW)
    expect(text).toContain('Gentile Team di Selezione,')
    expect(text).toContain('Oggetto: candidatura per il ruolo di Senior Product Manager presso Northwind Robotics')
    expect(text).toContain('Cordiali saluti,')
    expect(text).toContain('18 agosto 2026')
  })

  it('assembles the spanish letter with its own salutation, subject line, sign-off and date format', () => {
    const text = buildCoverLetter(app(), profile(), 'Aportaría tres años de experiencia.', 'es', NOW)
    expect(text).toContain('Estimado equipo de selección,')
    expect(text).toContain('Ref: candidatura al puesto de Senior Product Manager en Northwind Robotics')
    expect(text).toContain('Saludos cordiales,')
    expect(text).toContain('18 de agosto de 2026')
  })

  it('includes the GDPR consent line only in the italian letter', () => {
    const it = buildCoverLetter(app(), profile(), 'body', 'it', NOW)
    const en = buildCoverLetter(app(), profile(), 'body', 'en', NOW)
    const es = buildCoverLetter(app(), profile(), 'body', 'es', NOW)
    expect(it).toContain('Regolamento UE 2016/679')
    expect(en).not.toContain('Regolamento UE 2016/679')
    expect(es).not.toContain('Regolamento UE 2016/679')
  })

  it('prefixes the dateline with the profile location when set', () => {
    const text = buildCoverLetter(app(), profile({ location: 'Lisbon, Italy' }), 'body', 'en', NOW)
    expect(text.startsWith('Lisbon, Italy, August 18, 2026')).toBe(true)
  })

  it('omits the location prefix entirely when the profile has none set', () => {
    const text = buildCoverLetter(app(), profile({ location: '' }), 'body', 'en', NOW)
    expect(text.startsWith('August 18, 2026')).toBe(true)
  })
})
