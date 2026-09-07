import { describe, expect, it } from 'vitest'
import { EMPTY_PROFILE } from '@/api/types'
import { ImportError, parseEvidence, parseProfile, parseQuestionBank, toJson } from './memoryImport'

describe('parseEvidence', () => {
  it('parses a full item', () => {
    const [item] = parseEvidence(
      toJson([
        {
          id: 'EVI-1',
          oneLine: { en: 'one', it: 'uno', es: '' },
          paragraph: { en: 'para', it: '', es: '' },
          metrics: ['$500K'],
          tags: ['azure'],
        },
      ]),
    )
    expect(item.id).toBe('EVI-1')
    expect(item.oneLine.it).toBe('uno')
    expect(item.tags).toEqual(['azure'])
  })

  it('accepts a bare string as canonical english', () => {
    const [item] = parseEvidence(toJson([{ id: 'EVI-1', oneLine: 'just english' }]))
    expect(item.oneLine).toEqual({ en: 'just english', it: '', es: '' })
  })

  it('defaults omitted lists to empty rather than failing', () => {
    const [item] = parseEvidence(toJson([{ id: 'EVI-1' }]))
    expect(item.metrics).toEqual([])
    expect(item.tags).toEqual([])
  })

  it('rejects an object where a list belongs', () => {
    expect(() => parseEvidence(toJson({ id: 'EVI-1' }))).toThrow(ImportError)
  })

  it('rejects an item with no id, naming the position', () => {
    expect(() => parseEvidence(toJson([{ id: 'EVI-1' }, {}]))).toThrow(/Item 2/)
  })

  it('rejects a string where a tag list belongs rather than coercing', () => {
    expect(() => parseEvidence(toJson([{ id: 'EVI-1', tags: 'azure' }]))).toThrow(/must be a list/)
  })

  it('reports invalid JSON readably', () => {
    expect(() => parseEvidence('[{,}]')).toThrow(/not valid JSON/)
  })

  it('refuses an empty paste', () => {
    expect(() => parseEvidence('   ')).toThrow(/Nothing to import/)
  })
})

describe('parseQuestionBank', () => {
  it('keeps the label phrasing as a variant so the entry matches its own wording', () => {
    const [entry] = parseQuestionBank(
      toJson([{ key: 'notice', question: 'Notice period?', variants: ['Preavviso?'], answer: '1 month' }]),
    )
    expect(entry.variants).toEqual(['Notice period?', 'Preavviso?'])
  })

  it('does not duplicate the label when it is already a variant', () => {
    const [entry] = parseQuestionBank(
      toJson([{ question: 'Notice period?', variants: ['Notice period?', 'Preavviso?'] }]),
    )
    expect(entry.variants).toEqual(['Notice period?', 'Preavviso?'])
  })

  it('fills a missing id and updatedAt', () => {
    const [entry] = parseQuestionBank(toJson([{ question: 'Q?' }]))
    expect(entry.id).toBe('QB-1')
    expect(entry.updatedAt).not.toBe('')
  })

  it('rejects an entry with no question', () => {
    expect(() => parseQuestionBank(toJson([{ answer: 'orphan' }]))).toThrow(/no question/)
  })
})

describe('parseProfile', () => {
  it('parses salary ranges, keeping nulls', () => {
    const p = parseProfile(
      toJson({ salaryRanges: [{ currency: 'EUR', seniority: 'Mid', period: 'Year', min: 45000, max: null }] }),
    )
    expect(p.salaryRanges[0]).toEqual({ currency: 'EUR', seniority: 'Mid', period: 'Year', min: 45000, max: null })
  })

  it('treats a missing euWorkRights as false', () => {
    expect(parseProfile(toJson({})).euWorkRights).toBe(false)
  })

  it('rejects a non-boolean euWorkRights rather than coercing', () => {
    expect(() => parseProfile(toJson({ euWorkRights: 'yes' }))).toThrow(/true or false/)
  })

  it('rejects a non-numeric salary bound', () => {
    expect(() => parseProfile(toJson({ salaryRanges: [{ min: '45k' }] }))).toThrow(/must be a number/)
  })

  it('rejects a list, since the profile is one object', () => {
    expect(() => parseProfile(toJson([]))).toThrow(/single object/)
  })

  it('fills every omitted field from the empty profile when there is no base', () => {
    const p = parseProfile(toJson({ fullName: 'A' }))
    expect(p.fullName).toBe('A')
    expect(p.citizenships).toEqual([])
    expect(p.links).toEqual([])
  })

  it('keeps fields the paste omits, so a partial paste does not blank the profile', () => {
    const base = {
      ...EMPTY_PROFILE,
      fullName: 'Leandro',
      email: 'a@b.c',
      phone: '+39',
      citizenships: ['Portuguese', 'Brazilian'],
      links: [{ label: 'GitHub', url: 'https://example.com' }],
    }
    const p = parseProfile(toJson({ salaryRanges: [{ currency: 'EUR', seniority: 'Mid', period: 'Year', min: 45000, max: 55000 }] }), base)
    expect(p.salaryRanges).toHaveLength(1)
    expect(p.fullName).toBe('Leandro')
    expect(p.email).toBe('a@b.c')
    expect(p.citizenships).toEqual(['Portuguese', 'Brazilian'])
    expect(p.links).toEqual([{ label: 'GitHub', url: 'https://example.com' }])
  })

  it('lets an explicit empty list clear a field the base had filled', () => {
    const base = { ...EMPTY_PROFILE, certifications: ['CSPO'] }
    expect(parseProfile(toJson({ certifications: [] }), base).certifications).toEqual([])
  })

  it('accepts a bare list of salary ranges, keeping the rest of the profile', () => {
    const base = { ...EMPTY_PROFILE, fullName: 'Leandro', email: 'a@b.c' }
    const p = parseProfile(
      toJson([
        { currency: 'EUR', seniority: 'Mid', period: 'Year', min: 45000, max: 55000 },
        { currency: 'EUR', seniority: 'Freelance', period: 'Day', min: 250, max: 300 },
      ]),
      base,
    )
    expect(p.salaryRanges).toHaveLength(2)
    expect(p.fullName).toBe('Leandro')
    expect(p.email).toBe('a@b.c')
  })

  it('says which tab the evidence store belongs on', () => {
    expect(() => parseProfile(toJson([{ id: 'EVI-1', oneLine: { en: 'x' }, tags: [] }]))).toThrow(/evidence tab/)
  })

  it('says which tab the question bank belongs on', () => {
    expect(() => parseProfile(toJson([{ question: 'Notice period?', answer: '1 month' }]))).toThrow(/questions tab/)
  })

  it('still refuses a list it cannot recognise', () => {
    expect(() => parseProfile(toJson([{ nonsense: true }]))).toThrow(/single object/)
  })
})
