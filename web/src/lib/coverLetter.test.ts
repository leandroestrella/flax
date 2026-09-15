import { describe, expect, it } from 'vitest'
import {
  buildCoverLetter,
  coverLetterBodyPath,
  coverLetterPdfFileName,
  coverLetterPdfPath,
  coverLetterVars,
  defaultCoverLetterLanguage,
  defaultCoverLetterTemplate,
  renderTemplate,
} from './coverLetter'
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

function profile(overrides: Partial<Profile> = {}): Profile {
  return { ...EMPTY_PROFILE, fullName: 'Jordan Rivera', location: 'Turin, Italy', ...overrides }
}

describe('coverLetterBodyPath / coverLetterPdfPath', () => {
  it('keys by both application id and language, so switching language edits a separate draft', () => {
    expect(coverLetterBodyPath('APP-1', 'en')).toBe('cover-letters/APP-1-en.md')
    expect(coverLetterBodyPath('APP-1', 'it')).toBe('cover-letters/APP-1-it.md')
    expect(coverLetterPdfPath('APP-1', 'es')).toBe('cover-letters/APP-1-es.pdf')
  })
})

describe('coverLetterPdfFileName', () => {
  it('names the download after the candidate and the company', () => {
    expect(coverLetterPdfFileName('Alexis Leandro Estrella', 'Virtuozzo')).toBe('Alexis Leandro Estrella Cover Letter Virtuozzo.pdf')
  })

  it('drops characters filesystems refuse, and leaves no stray spaces for missing parts', () => {
    expect(coverLetterPdfFileName('Alexis Leandro Estrella', 'Acme/Beta: "Labs"?')).toBe('Alexis Leandro Estrella Cover Letter Acme Beta Labs.pdf')
    expect(coverLetterPdfFileName('', '  Virtuozzo ')).toBe('Cover Letter Virtuozzo.pdf')
    expect(coverLetterPdfFileName('Alexis Leandro Estrella', '')).toBe('Alexis Leandro Estrella Cover Letter.pdf')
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

describe('renderTemplate', () => {
  it('substitutes every known token', () => {
    const vars = coverLetterVars(app(), profile({ phone: '+1 555 0100', email: 'jordan@example.com' }), 'body text', 'en', NOW)
    const text = renderTemplate('{{fullName}} — {{role}} at {{company}} — {{date}}\n{{body}}', vars)
    expect(text).toBe('Jordan Rivera — Senior Product Manager at Northwind Robotics — August 18, 2026\nbody text')
  })

  it('renders an unknown token as empty rather than throwing', () => {
    const vars = coverLetterVars(app(), profile(), 'x', 'en', NOW)
    expect(renderTemplate('a{{nonsense}}b', vars)).toBe('ab')
  })
})

describe('coverLetterVars', () => {
  it('joins only the contact fields that are actually set, without dangling separators', () => {
    const vars = coverLetterVars(app(), profile({ location: 'Turin, Italy', phone: '', email: 'jordan@example.com' }), 'x', 'en', NOW)
    expect(vars.contactLine).toBe('Turin, Italy · jordan@example.com')
  })

  it('extracts a display-cleaned linkedin url from profile links', () => {
    const withLinks = profile({ links: [{ label: 'LinkedIn', url: 'https://www.linkedin.com/in/jordanrivera/' }] })
    const vars = coverLetterVars(app(), withLinks, 'x', 'en', NOW)
    expect(vars.linkedin).toBe('linkedin.com/in/jordanrivera')
  })

  it('formats the date per language locale', () => {
    expect(coverLetterVars(app(), profile(), 'x', 'en', NOW).date).toBe('August 18, 2026')
    expect(coverLetterVars(app(), profile(), 'x', 'it', NOW).date).toBe('18 agosto 2026')
    expect(coverLetterVars(app(), profile(), 'x', 'es', NOW).date).toBe('18 de agosto de 2026')
  })
})

describe('buildCoverLetter', () => {
  it('uses the built-in default template when none is stored', () => {
    const text = buildCoverLetter(app(), profile(), 'I would bring three years of platform experience.', 'en', '', NOW)
    expect(text).toContain('Dear Northwind Robotics Team,')
    expect(text).toContain('Senior Product Manager, Northwind Robotics')
    expect(text).toContain('I would bring three years of platform experience.')
    expect(text).toContain('Best regards,')
    expect(text).toContain('Jordan Rivera')
    expect(text).toContain('August 18, 2026')
  })

  it('includes the GDPR consent line in the italian default but not english/spanish', () => {
    const it = buildCoverLetter(app(), profile(), 'body', 'it', '', NOW)
    const en = buildCoverLetter(app(), profile(), 'body', 'en', '', NOW)
    const es = buildCoverLetter(app(), profile(), 'body', 'es', '', NOW)
    expect(it).toContain('Regolamento UE 2016/679')
    expect(en).not.toContain('Regolamento UE 2016/679')
    expect(es).not.toContain('Regolamento UE 2016/679')
  })

  it('uses a stored (customized) template instead of the default when one is given', () => {
    const text = buildCoverLetter(app(), profile(), 'body text', 'en', 'Custom: {{fullName}} / {{body}}', NOW)
    expect(text).toBe('Custom: Jordan Rivera / body text\n')
  })

  it('falls back to the default template when the stored one is blank', () => {
    const withDefault = buildCoverLetter(app(), profile(), 'body', 'en', '', NOW)
    const withWhitespaceOnly = buildCoverLetter(app(), profile(), 'body', 'en', '   ', NOW)
    expect(withWhitespaceOnly).toBe(withDefault)
  })
})

describe('defaultCoverLetterTemplate', () => {
  it('has one default per supported language', () => {
    expect(defaultCoverLetterTemplate('en')).toContain('{{body}}')
    expect(defaultCoverLetterTemplate('it')).toContain('{{body}}')
    expect(defaultCoverLetterTemplate('es')).toContain('{{body}}')
  })
})
